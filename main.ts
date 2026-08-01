import {
	App,
	Component,
	debounce,
	MarkdownRenderChild,
	MarkdownRenderer,
	Notice,
	Plugin,
	PluginSettingTab,
	Setting,
	TFile,
} from "obsidian";
import Sortable from "sortablejs";

// ── Réglages ────────────────────────────────────────────────────────────────
interface CockpitSettings {
	aggregateTags: string; // tags à agréger (préfixe), séparés par des virgules
	upcomingDays: number; // seuil « Prochainement » en jours
	laterTag: string; // tag « Plus tard »
	excludeFolders: string; // dossiers ignorés (préfixes), séparés par des virgules
	cockpitNotePath: string; // note à ouvrir via la commande « Ouvrir la note Cockpit »
}

const DEFAULT_SETTINGS: CockpitSettings = {
	aggregateTags: "#perso",
	upcomingDays: 10,
	laterTag: "#someday",
	excludeFolders: "5 Archive, 0 Inbox",
	cockpitNotePath: "",
};

// ── Modèle d'une tâche ────────────────────────────────────────────────────────
interface CockpitTask {
	file: TFile;
	line: number;
	raw: string;
	id: string;
	due: string | null;
	isLater: boolean;
	diff: number | null;
}

// Accès (typé) à l'API publique du plugin Tasks, si présent.
interface TasksApi {
	executeToggleTaskDoneCommand?: (line: string, path: string) => string;
}

const TAG_RE = /#[A-Za-z0-9_/\-À-ÿ]+/g;
const DUE_RE = /📅\s*(\d{4}-\d{2}-\d{2})/;
const ID_RE = /🆔\s*(\S+)/u;

function getTasksApi(app: App): TasksApi | undefined {
	const host = app as unknown as {
		plugins?: { plugins?: Record<string, { apiV1?: TasksApi }> };
	};
	return host.plugins?.plugins?.["obsidian-tasks-plugin"]?.apiV1;
}

function errMsg(e: unknown): string {
	return e instanceof Error ? e.message : String(e);
}

// ── Plugin ───────────────────────────────────────────────────────────────────
export default class CockpitPlugin extends Plugin {
	settings: CockpitSettings;
	order: string[] = []; // ordre manuel = liste d'IDs
	private pendingIdWrites: { file: TFile; line: number; id: string }[] = [];
	private idWriteChain: Promise<void> | null = null;
	private activeBlocks = new Set<HTMLElement>();
	private renderComps = new Map<HTMLElement, Component>();
	private lastRenderDay = "";
	private selfWriteAt = 0;
	private debouncedRefresh = debounce(() => this.refreshAll(), 700, false);

	async onload() {
		await this.loadState();

		this.registerMarkdownCodeBlockProcessor("cockpit", async (_source, el, ctx) => {
			this.activeBlocks.add(el);
			ctx.addChild(new CockpitBlock(el, () => this.disposeBlock(el)));
			await this.renderInto(el);
		});

		// Auto-refresh quand une tâche change dans le vault (en ignorant nos propres écritures).
		this.registerEvent(
			this.app.metadataCache.on("changed", () => {
				if (Date.now() - this.selfWriteAt < 1500) return;
				this.debouncedRefresh();
			})
		);
		this.registerEvent(
			this.app.vault.on("delete", () => {
				this.debouncedRefresh();
			})
		);
		this.registerEvent(
			this.app.vault.on("rename", () => {
				this.debouncedRefresh();
			})
		);

		// Changement de jour → recalcul des horizons (en cours / prochainement / plus tard).
		this.registerInterval(
			window.setInterval(() => {
				if (this.todayStr() !== this.lastRenderDay) this.refreshAll();
			}, 60000)
		);

		// Commande palette : ouvrir la note qui contient le Cockpit.
		this.addCommand({
			id: "open-cockpit-note",
			name: "Ouvrir la note Cockpit",
			callback: () => this.openCockpitNote(),
		});

		this.addSettingTab(new CockpitSettingTab(this.app, this));
	}

	private openCockpitNote() {
		const path = (this.settings.cockpitNotePath || "").trim();
		if (!path) {
			new Notice("Task Cockpit : renseigne le chemin de la note dans les réglages.");
			return;
		}
		const file = this.app.vault.getAbstractFileByPath(path);
		if (file instanceof TFile) {
			void this.app.workspace.getLeaf(false).openFile(file);
		} else {
			new Notice("Task Cockpit : note introuvable — " + path);
		}
	}

	onunload() {
		for (const comp of this.renderComps.values()) comp.unload();
		this.renderComps.clear();
	}

	private disposeBlock(el: HTMLElement) {
		this.activeBlocks.delete(el);
		const comp = this.renderComps.get(el);
		if (comp) comp.unload();
		this.renderComps.delete(el);
	}

	private todayStr(): string {
		const d = new Date();
		return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
	}

	private refreshAll() {
		for (const el of this.activeBlocks) void this.renderInto(el);
	}

	async loadState() {
		const d = ((await this.loadData()) ?? {}) as Partial<CockpitSettings> & { order?: unknown };
		const { order, ...rest } = d;
		this.settings = Object.assign({}, DEFAULT_SETTINGS, rest);
		this.order = Array.isArray(order) ? (order as string[]) : [];
	}

	async saveState() {
		await this.saveData(Object.assign({}, this.settings, { order: this.order }));
	}

	// ── Agrégation ──────────────────────────────────────────────────────────────
	private parseList(csv: string): string[] {
		return csv
			.split(",")
			.map((s) => s.trim())
			.filter(Boolean);
	}

	private matchesTag(tag: string, wanted: string): boolean {
		return tag === wanted || tag.startsWith(wanted + "/");
	}

	private genId(): string {
		return "tlc-" + Math.random().toString(36).slice(2, 8);
	}

	async collectTasks(): Promise<CockpitTask[]> {
		const wantedTags = this.parseList(this.settings.aggregateTags);
		const later = this.settings.laterTag.trim();
		const excludes = this.parseList(this.settings.excludeFolders);

		const today = new Date();
		today.setHours(0, 0, 0, 0);

		this.pendingIdWrites = [];
		const out: CockpitTask[] = [];

		for (const file of this.app.vault.getMarkdownFiles()) {
			if (excludes.some((pre) => file.path === pre || file.path.startsWith(pre + "/"))) continue;

			const items = this.app.metadataCache.getFileCache(file)?.listItems;
			if (!items || !items.some((li) => li.task === " ")) continue;

			const lines = (await this.app.vault.cachedRead(file)).split("\n");

			for (const li of items) {
				if (li.task !== " ") continue;
				const lineNo = li.position.start.line;
				const raw = lines[lineNo] ?? "";

				const lineTags = raw.match(TAG_RE) ?? [];
				if (!lineTags.some((t) => wantedTags.some((w) => this.matchesTag(t, w)))) continue;

				const isLater = !!later && lineTags.some((t) => this.matchesTag(t, later));
				const dueM = raw.match(DUE_RE);
				const due = dueM ? dueM[1] : null;

				let diff: number | null = null;
				if (due) {
					const d = new Date(due + "T00:00:00");
					diff = Math.round((d.getTime() - today.getTime()) / 86400000);
				}

				const idM = raw.match(ID_RE);
				let id: string;
				if (idM) {
					id = idM[1];
				} else {
					id = this.genId();
					this.pendingIdWrites.push({ file, line: lineNo, id });
				}

				out.push({ file, line: lineNo, raw, id, due, isLater, diff });
			}
		}
		return out;
	}

	/**
	 * Écrit les 🆔 manquants dans les notes (par fichier, atomique).
	 * Sérialisé : `refreshAll()` lance tous les blocs en parallèle, donc deux
	 * rendus peuvent appeler cette méthode en même temps. Sans file d'attente,
	 * ils écrivaient la même liste deux fois → ` 🆔 x 🆔 x`.
	 */
	private applyIdWrites(): Promise<void> {
		const next = (this.idWriteChain ?? Promise.resolve()).then(() => this.flushIdWrites());
		this.idWriteChain = next.catch(() => undefined);
		return next;
	}

	private async flushIdWrites() {
		// Capture + vidage SYNCHRONES, avant le moindre await.
		const writes = this.pendingIdWrites;
		this.pendingIdWrites = [];
		if (!writes.length) return;
		const byFile = new Map<string, { file: TFile; edits: Map<number, string> }>();
		for (const w of writes) {
			let entry = byFile.get(w.file.path);
			if (!entry) {
				entry = { file: w.file, edits: new Map() };
				byFile.set(w.file.path, entry);
			}
			entry.edits.set(w.line, w.id);
		}
		for (const { file, edits } of byFile.values()) {
			await this.app.vault.process(file, (data) => {
				const lines = data.split("\n");
				for (const [lineNo, id] of edits) {
					if (lines[lineNo] !== undefined) lines[lineNo] = this.injectId(lines[lineNo], id);
				}
				return lines.join("\n");
			});
		}
		this.selfWriteAt = Date.now();
	}

	/** Pose ` 🆔 id` en fin de ligne, mais AVANT un éventuel block-id `^xxx`. */
	private injectId(line: string, id: string): string {
		// `vault.process` fournit le contenu FRAIS du disque : si un autre rendu a
		// posé un 🆔 entre-temps, on le voit et on ne double jamais.
		if (ID_RE.test(line)) return line;
		const m = line.match(/\s\^[\w-]+\s*$/);
		if (m && m.index !== undefined) {
			return line.slice(0, m.index) + ` 🆔 ${id}` + line.slice(m.index);
		}
		return line.replace(/\s+$/, "") + ` 🆔 ${id}`;
	}

	categorize(tasks: CockpitTask[]) {
		const up = this.settings.upcomingDays;
		const enCours: CockpitTask[] = [];
		const prochain: CockpitTask[] = [];
		const plusTard: CockpitTask[] = [];
		for (const t of tasks) {
			if (t.isLater) plusTard.push(t);
			else if (t.diff === null) enCours.push(t);
			else if (t.diff <= 0) enCours.push(t);
			else if (t.diff <= up) prochain.push(t);
			else plusTard.push(t);
		}
		return { enCours, prochain, plusTard };
	}

	/** Trie une section selon l'ordre manuel (IDs). Les nouvelles tâches remontent en tête. */
	private sortByOrder(tasks: CockpitTask[]): CockpitTask[] {
		const idx = new Map(this.order.map((id, i) => [id, i]));
		return tasks.slice().sort((a, b) => {
			const ia = idx.has(a.id) ? (idx.get(a.id) as number) : -1;
			const ib = idx.has(b.id) ? (idx.get(b.id) as number) : -1;
			if (ia === -1 && ib === -1) return (a.diff ?? 9e9) - (b.diff ?? 9e9);
			if (ia === -1) return -1;
			if (ib === -1) return 1;
			return ia - ib;
		});
	}

	// ── Rendu ───────────────────────────────────────────────────────────────────
	async renderInto(el: HTMLElement) {
		const prev = this.renderComps.get(el);
		if (prev) prev.unload();
		const comp = new Component();
		comp.load();
		this.renderComps.set(el, comp);

		el.empty();
		const root = el.createDiv({ cls: "cockpit" });

		const header = root.createDiv({ cls: "cockpit-header" });
		header.createSpan({ cls: "cockpit-htitle", text: "🛫 Cockpit" });
		const btn = header.createEl("button", { cls: "cockpit-refresh", text: "⟳" });
		btn.setAttr("aria-label", "Rafraîchir");
		this.onClickLP(btn, () => this.renderInto(el));

		const body = root.createDiv({ cls: "cockpit-body" });
		body.setText("Chargement…");

		try {
			const tasks = await this.collectTasks();
			try {
				await this.applyIdWrites();
			} catch (e) {
				console.error("Task Cockpit — écriture des IDs échouée :", e);
			}

			body.empty();
			const rerender = () => {
				void this.renderInto(el);
			};
			const cat = this.categorize(tasks);
			await this.renderSection(body, "🔴 En cours", this.sortByOrder(cat.enCours), rerender, comp);
			await this.renderSection(body, "🟡 Prochainement", this.sortByOrder(cat.prochain), rerender, comp);
			await this.renderSection(body, "🟢 Plus tard", this.sortByOrder(cat.plusTard), rerender, comp);
			this.lastRenderDay = this.todayStr();
		} catch (e) {
			body.empty();
			body.createDiv({ cls: "cockpit-error", text: "⚠️ Erreur : " + errMsg(e) });
			console.error("Task Cockpit — rendu échoué :", e);
		}
	}

	private async renderSection(
		root: HTMLElement,
		title: string,
		tasks: CockpitTask[],
		rerender: () => void,
		comp: Component
	) {
		const sec = root.createDiv({ cls: "cockpit-section" });
		sec.createDiv({ cls: "cockpit-section-title", text: `${title} (${tasks.length})` });

		if (!tasks.length) {
			sec.createDiv({ cls: "cockpit-empty", text: "—" });
			return;
		}

		const ul = sec.createEl("ul", { cls: "cockpit-list" });
		for (const t of tasks) {
			const li = ul.createEl("li", { cls: "cockpit-task" });
			li.dataset.id = t.id;

			li.createSpan({ cls: "cockpit-grip", text: "⠿" }).setAttr("aria-label", "Glisser");

			const box = li.createSpan({ cls: "cockpit-box", text: "▢" });
			box.setAttr("aria-label", "Marquer fait");
			this.onClickLP(box, async () => {
				box.setText("☑");
				await this.completeTask(t);
				rerender();
			});

			const txt = li.createSpan({ cls: "cockpit-text" });
			await MarkdownRenderer.render(this.app, this.cleanText(t.raw) || "(tâche)", txt, t.file.path, comp);

			if (/🔁/.test(t.raw)) li.createSpan({ cls: "cockpit-recur", text: "🔁" });
			li.createSpan({ cls: "cockpit-due", text: this.dueLabel(t.diff) });

			const src = li.createEl("a", { cls: "cockpit-src", text: "↗" });
			src.setAttr("aria-label", t.file.basename);
			this.onClickLP(src, () => this.openTask(t));
		}

		Sortable.create(ul, {
			handle: ".cockpit-grip",
			animation: 150,
			ghostClass: "cockpit-ghost",
			onEnd: () => {
				void this.persistOrder(root);
			},
		});
	}

	/** Reconstruit l'ordre global à partir de l'ordre affiché (toutes sections). */
	private async persistOrder(root: HTMLElement) {
		const ids: string[] = [];
		root.querySelectorAll<HTMLElement>(".cockpit-task").forEach((li) => {
			if (li.dataset.id) ids.push(li.dataset.id);
		});
		this.order = ids;
		await this.saveState();
	}

	private cleanText(raw: string): string {
		let s = raw;
		s = s.replace(/^\s*[-*+]\s*\[[ ]\]\s*/, ""); // case à cocher
		s = s.replace(/\*\([^)]*\)\*/g, ""); // provenance
		s = s.replace(/🔁[^📅⏳🛫➕✅🔺⏫🔼🔽⏬🆔⛔#]*/gu, ""); // récurrence → badge
		s = s.replace(/[📅⏳🛫➕✅]\s*\d{4}-\d{2}-\d{2}/gu, ""); // dates Tasks
		s = s.replace(/[🔺⏫🔼🔽⏬]/gu, ""); // priorité
		s = s.replace(/🆔\s*\S+/gu, "").replace(/⛔\s*\S+/gu, ""); // id / dépendances
		s = s.replace(/#[A-Za-z0-9_/\-À-ÿ]+/g, ""); // tags
		s = s.replace(/\s{2,}/g, " ").trim();
		return s;
	}

	private dueLabel(diff: number | null): string {
		if (diff === null) return "sans date";
		if (diff < 0) return `retard ${-diff} j`;
		if (diff === 0) return "aujourd'hui";
		return `dans ${diff} j`;
	}

	private openTask(t: CockpitTask) {
		void this.app.workspace.getLeaf(false).openFile(t.file, { eState: { line: t.line } });
	}

	/** Rend un élément cliquable de façon fiable DANS un bloc de code en Live Preview :
	 *  on neutralise le mousedown (sinon CodeMirror place le curseur et re-rend le bloc). */
	private onClickLP(el: HTMLElement, handler: (e: MouseEvent) => unknown) {
		el.addEventListener("mousedown", (e) => {
			e.preventDefault();
			e.stopPropagation();
		});
		el.addEventListener("click", (e) => {
			e.preventDefault();
			e.stopPropagation();
			void handler(e);
		});
	}

	/** Coche la tâche dans sa note source. Récurrence gérée par le plugin Tasks (occurrence suivante). */
	private async completeTask(t: CockpitTask) {
		const tasksApi = getTasksApi(this.app);
		await this.app.vault.process(t.file, (data) => {
			const lines = data.split("\n");
			let idx = t.line;
			if (lines[idx] === undefined || !lines[idx].includes(t.id)) {
				idx = lines.findIndex((l) => l.includes(t.id));
			}
			if (idx < 0 || lines[idx] === undefined) return data;

			const orig = lines[idx];
			if (tasksApi?.executeToggleTaskDoneCommand) {
				try {
					const toggled = tasksApi.executeToggleTaskDoneCommand(orig, t.file.path);
					lines.splice(idx, 1, ...toggled.split("\n"));
				} catch (e) {
					console.error("Task Cockpit — bascule via Tasks échouée, fallback simple :", e);
					lines[idx] = orig.replace(/\[ \]/, "[x]");
				}
			} else {
				lines[idx] = orig.replace(/\[ \]/, "[x]");
			}
			return lines.join("\n");
		});
		this.selfWriteAt = Date.now();
	}
}

// ── Onglet de réglages ────────────────────────────────────────────────────────
class CockpitSettingTab extends PluginSettingTab {
	plugin: CockpitPlugin;

	constructor(app: App, plugin: CockpitPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		new Setting(containerEl)
			.setName("Tags à agréger")
			.setDesc(
				"Tâches à faire remonter (séparés par des virgules). Filtrage par préfixe : #perso ramène aussi #perso/routine/quotidien."
			)
			.addText((t) =>
				t.setValue(this.plugin.settings.aggregateTags).onChange(async (v) => {
					this.plugin.settings.aggregateTags = v.trim();
					await this.plugin.saveState();
				})
			);

		new Setting(containerEl)
			.setName("Seuil « Prochainement » (jours)")
			.setDesc("Une tâche due dans ce nombre de jours ou moins va dans « Prochainement ».")
			.addText((t) =>
				t.setValue(String(this.plugin.settings.upcomingDays)).onChange(async (v) => {
					const n = parseInt(v, 10);
					if (!isNaN(n) && n > 0) {
						this.plugin.settings.upcomingDays = n;
						await this.plugin.saveState();
					}
				})
			);

		new Setting(containerEl)
			.setName("Tag « Plus tard »")
			.setDesc("Les tâches portant ce tag vont dans « Plus tard ».")
			.addText((t) =>
				t.setValue(this.plugin.settings.laterTag).onChange(async (v) => {
					this.plugin.settings.laterTag = v.trim();
					await this.plugin.saveState();
				})
			);

		new Setting(containerEl)
			.setName("Dossiers exclus")
			.setDesc("Chemins ignorés (préfixes), séparés par des virgules. Ex : 5 Archive, 0 Inbox.")
			.addText((t) =>
				t.setValue(this.plugin.settings.excludeFolders).onChange(async (v) => {
					this.plugin.settings.excludeFolders = v.trim();
					await this.plugin.saveState();
				})
			);

		new Setting(containerEl)
			.setName("Note du Cockpit")
			.setDesc(
				"Chemin de la note à ouvrir via la commande « Ouvrir la note Cockpit » (palette Cmd/Ctrl+P). Ex : 0 Inbox/Cockpit — Tâches perso.md"
			)
			.addText((t) =>
				t.setValue(this.plugin.settings.cockpitNotePath).onChange(async (v) => {
					this.plugin.settings.cockpitNotePath = v.trim();
					await this.plugin.saveState();
				})
			);
	}
}

// Cycle de vie d'un bloc ```cockpit``` (pour se désinscrire à sa destruction).
class CockpitBlock extends MarkdownRenderChild {
	constructor(containerEl: HTMLElement, private onUnloadCb: () => void) {
		super(containerEl);
	}
	onunload() {
		this.onUnloadCb();
	}
}
