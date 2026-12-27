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
import {
	BlockOptions,
	SortMode,
	UiLanguage,
	UiStrings,
	categorizeTasks,
	cleanTaskText,
	formatDueLabel,
	getUiStrings,
	parseBlockOptions,
	resolveLanguage,
	sortTasks,
} from "./cockpit_logic";

// ── Settings ─────────────────────────────────────────────────────────────────
interface CockpitSettings {
	aggregateTags: string;
	upcomingDays: number;
	laterTag: string;
	excludeFolders: string;
	cockpitNotePath: string;
	defaultSortMode: SortMode;
	language: UiLanguage;
}

const DEFAULT_SETTINGS: CockpitSettings = {
	aggregateTags: "#todo",
	upcomingDays: 10,
	laterTag: "#someday",
	excludeFolders: "",
	cockpitNotePath: "",
	defaultSortMode: "manual",
	language: "auto",
};

// ── Task model ───────────────────────────────────────────────────────────────
interface CockpitTask {
	file: TFile;
	line: number;
	raw: string;
	id: string;
	due: string | null;
	isLater: boolean;
	diff: number | null;
}

interface BlockState {
	source: string;
	sortOverride?: SortMode;
}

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

function getObsidianLocale(): string {
	try {
		return window.localStorage.getItem("language") ?? navigator.language ?? "en";
	} catch {
		return "en";
	}
}

function errMsg(e: unknown): string {
	return e instanceof Error ? e.message : String(e);
}

// ── Plugin ───────────────────────────────────────────────────────────────────
export default class CockpitPlugin extends Plugin {
	settings: CockpitSettings;
	order: string[] = []; // manual order = list of task IDs
	private pendingIdWrites: { file: TFile; line: number; id: string }[] = [];
	private idWriteChain: Promise<void> | null = null;
	private activeBlocks = new Map<HTMLElement, BlockState>();
	private renderComps = new Map<HTMLElement, Component>();
	private lastRenderDay = "";
	private selfWriteAt = 0;
	private debouncedRefresh = debounce(() => this.refreshAll(), 700, false);

	getStrings(): UiStrings {
		const lang = resolveLanguage(this.settings.language, getObsidianLocale());
		return getUiStrings(lang);
	}

	async onload() {
		await this.loadState();

		this.registerMarkdownCodeBlockProcessor("cockpit", async (source, el, ctx) => {
			this.activeBlocks.set(el, { source });
			ctx.addChild(new CockpitBlock(el, () => this.disposeBlock(el)));
			await this.renderInto(el);
		});

		// Auto-refresh when a task changes in the vault (ignoring our own writes).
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

		// Day rollover -> recompute horizons.
		this.registerInterval(
			window.setInterval(() => {
				if (this.todayStr() !== this.lastRenderDay) this.refreshAll();
			}, 60000)
		);

		this.addCommand({
			id: "open-cockpit-note",
			name: this.getStrings().cmdOpenCockpit,
			callback: () => this.openCockpitNote(),
		});

		this.addSettingTab(new CockpitSettingTab(this.app, this));
	}

	private openCockpitNote() {
		const s = this.getStrings();
		const path = (this.settings.cockpitNotePath || "").trim();
		if (!path) {
			new Notice(s.noticeSetPath);
			return;
		}
		const file = this.app.vault.getAbstractFileByPath(path);
		if (file instanceof TFile) {
			void this.app.workspace.getLeaf(false).openFile(file);
		} else {
			new Notice(s.noticeNotFound + path);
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

	refreshAll() {
		for (const el of this.activeBlocks.keys()) void this.renderInto(el);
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

	// ── Aggregation ──────────────────────────────────────────────────────────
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

	async collectTasks(blockOpts: BlockOptions): Promise<CockpitTask[]> {
		const wantedTags = this.parseList(blockOpts.tags ?? this.settings.aggregateTags);
		const later = (blockOpts.laterTag ?? this.settings.laterTag).trim();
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
				if (wantedTags.length > 0 && !lineTags.some((t) => wantedTags.some((w) => this.matchesTag(t, w)))) {
					continue;
				}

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
	 * Writes missing 🆔 tokens atomically per file, serialized across concurrent renders.
	 */
	private applyIdWrites(): Promise<void> {
		const next = (this.idWriteChain ?? Promise.resolve()).then(() => this.flushIdWrites());
		this.idWriteChain = next.catch(() => undefined);
		return next;
	}

	private async flushIdWrites() {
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

	/** Places ` 🆔 id` at end of line, before any optional block-id `^xxx`. */
	private injectId(line: string, id: string): string {
		if (ID_RE.test(line)) return line;
		const m = line.match(/\s\^[\w-]+\s*$/);
		if (m && m.index !== undefined) {
			return line.slice(0, m.index) + ` 🆔 ${id}` + line.slice(m.index);
		}
		return line.replace(/\s+$/, "") + ` 🆔 ${id}`;
	}

	// ── Rendering ────────────────────────────────────────────────────────────
	async renderInto(el: HTMLElement) {
		const prev = this.renderComps.get(el);
		if (prev) prev.unload();
		const comp = new Component();
		comp.load();
		this.renderComps.set(el, comp);

		const state = this.activeBlocks.get(el) ?? { source: "" };
		const blockOpts = parseBlockOptions(state.source);
		const sortMode: SortMode =
			state.sortOverride ?? blockOpts.sort ?? this.settings.defaultSortMode ?? "manual";
		const upcomingDays = blockOpts.upcomingDays ?? this.settings.upcomingDays;
		const strings = this.getStrings();

		el.empty();
		const root = el.createDiv({
			cls: sortMode === "due" ? "cockpit cockpit-sorted-due" : "cockpit",
		});

		const header = root.createDiv({ cls: "cockpit-header" });
		header.createSpan({
			cls: "cockpit-htitle",
			text: blockOpts.title || strings.defaultTitle,
		});

		const actions = header.createDiv({ cls: "cockpit-actions" });

		const sortBtn = actions.createEl("button", {
			cls:
				sortMode === "due"
					? "cockpit-sort-toggle is-due"
					: "cockpit-sort-toggle",
			text: sortMode === "due" ? strings.sortDue : strings.sortManual,
		});
		sortBtn.setAttr("aria-label", strings.sortToggleTip);
		sortBtn.setAttr("title", strings.sortToggleTip);
		this.onClickLP(sortBtn, () => {
			state.sortOverride = sortMode === "manual" ? "due" : "manual";
			this.activeBlocks.set(el, state);
			void this.renderInto(el);
		});

		const btn = actions.createEl("button", { cls: "cockpit-refresh", text: "⟳" });
		btn.setAttr("aria-label", strings.refresh);
		btn.setAttr("title", strings.refresh);
		this.onClickLP(btn, () => this.renderInto(el));

		const body = root.createDiv({ cls: "cockpit-body" });
		body.setText(strings.loading);

		try {
			const tasks = await this.collectTasks(blockOpts);
			try {
				await this.applyIdWrites();
			} catch (e) {
				console.error("Tasks Cockpit — ID write failed:", e);
			}

			body.empty();
			const rerender = () => {
				void this.renderInto(el);
			};
			const cat = categorizeTasks(tasks, upcomingDays);
			await this.renderSection(
				body,
				strings.secInProgress,
				sortTasks(cat.inProgress, this.order, sortMode),
				rerender,
				comp,
				sortMode,
				strings
			);
			await this.renderSection(
				body,
				strings.secUpcoming,
				sortTasks(cat.upcoming, this.order, sortMode),
				rerender,
				comp,
				sortMode,
				strings
			);
			await this.renderSection(
				body,
				strings.secLater,
				sortTasks(cat.later, this.order, sortMode),
				rerender,
				comp,
				sortMode,
				strings
			);
			this.lastRenderDay = this.todayStr();
		} catch (e) {
			body.empty();
			body.createDiv({ cls: "cockpit-error", text: strings.errorPrefix + errMsg(e) });
			console.error("Tasks Cockpit — render failed:", e);
		}
	}

	private async renderSection(
		root: HTMLElement,
		title: string,
		tasks: CockpitTask[],
		rerender: () => void,
		comp: Component,
		sortMode: SortMode,
		strings: UiStrings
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

			const grip = li.createSpan({
				cls: sortMode === "due" ? "cockpit-grip is-disabled" : "cockpit-grip",
				text: "⠿",
			});
			grip.setAttr(
				"aria-label",
				sortMode === "due" ? strings.dragDisabledTip : strings.dragLabel
			);
			if (sortMode === "due") {
				grip.setAttr("title", strings.dragDisabledTip);
			}

			const box = li.createSpan({ cls: "cockpit-box", text: "▢" });
			box.setAttr("aria-label", strings.markDone);
			this.onClickLP(box, async () => {
				box.setText("☑");
				await this.completeTask(t);
				rerender();
			});

			const txt = li.createSpan({ cls: "cockpit-text" });
			await MarkdownRenderer.render(
				this.app,
				cleanTaskText(t.raw) || strings.untitledTask,
				txt,
				t.file.path,
				comp
			);

			if (/🔁/.test(t.raw)) li.createSpan({ cls: "cockpit-recur", text: "🔁" });
			const dueCls =
				t.diff !== null && t.diff < 0
					? "cockpit-due is-overdue"
					: t.diff === 0
						? "cockpit-due is-today"
						: "cockpit-due";
			li.createSpan({ cls: dueCls, text: formatDueLabel(t.diff, strings) });

			const src = li.createEl("a", { cls: "cockpit-src", text: "↗" });
			src.setAttr("aria-label", t.file.basename);
			src.setAttr("title", t.file.basename);
			this.onClickLP(src, () => this.openTask(t));
		}

		if (sortMode === "manual") {
			Sortable.create(ul, {
				handle: ".cockpit-grip",
				animation: 150,
				ghostClass: "cockpit-ghost",
				onEnd: () => {
					void this.persistOrder(root);
				},
			});
		}
	}

	/** Rebuilds global manual order from currently displayed tasks while preserving IDs from other blocks. */
	private async persistOrder(root: HTMLElement) {
		const visibleIds: string[] = [];
		root.querySelectorAll<HTMLElement>(".cockpit-task").forEach((li) => {
			if (li.dataset.id) visibleIds.push(li.dataset.id);
		});
		const visibleSet = new Set(visibleIds);
		const preservedOthers = this.order.filter((id) => !visibleSet.has(id));
		this.order = [...visibleIds, ...preservedOthers];
		await this.saveState();
	}

	private openTask(t: CockpitTask) {
		void this.app.workspace.getLeaf(false).openFile(t.file, { eState: { line: t.line } });
	}

	/** Reliable clicks inside a Live Preview code block (prevents CodeMirror focusing the fence). */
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

	/** Ticks the task in its source note (delegating recurrence rollover to Tasks plugin if installed). */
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
					console.error("Tasks Cockpit — Tasks API toggle failed, falling back:", e);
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

// ── Settings tab ─────────────────────────────────────────────────────────────
class CockpitSettingTab extends PluginSettingTab {
	plugin: CockpitPlugin;

	constructor(app: App, plugin: CockpitPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();
		const s = this.plugin.getStrings();

		new Setting(containerEl)
			.setName(s.setLanguageName)
			.setDesc(s.setLanguageDesc)
			.addDropdown((d) =>
				d
					.addOption("auto", "Auto (Obsidian)")
					.addOption("en", "English")
					.addOption("fr", "Français")
					.setValue(this.plugin.settings.language)
					.onChange(async (v) => {
						this.plugin.settings.language = v as UiLanguage;
						await this.plugin.saveState();
						this.plugin.refreshAll();
						this.display();
					})
			);

		new Setting(containerEl)
			.setName(s.setDefaultSortName)
			.setDesc(s.setDefaultSortDesc)
			.addDropdown((d) =>
				d
					.addOption("manual", s.sortManual)
					.addOption("due", s.sortDue)
					.setValue(this.plugin.settings.defaultSortMode)
					.onChange(async (v) => {
						this.plugin.settings.defaultSortMode = v as SortMode;
						await this.plugin.saveState();
						this.plugin.refreshAll();
					})
			);

		new Setting(containerEl)
			.setName(s.setTagsName)
			.setDesc(s.setTagsDesc)
			.addText((t) =>
				t.setValue(this.plugin.settings.aggregateTags).onChange(async (v) => {
					this.plugin.settings.aggregateTags = v.trim();
					await this.plugin.saveState();
				})
			);

		new Setting(containerEl)
			.setName(s.setUpcomingName)
			.setDesc(s.setUpcomingDesc)
			.addText((t) =>
				t.setValue(String(this.plugin.settings.upcomingDays)).onChange(async (v) => {
					const n = parseInt(v, 10);
					if (!Number.isNaN(n) && n > 0) {
						this.plugin.settings.upcomingDays = n;
						await this.plugin.saveState();
					}
				})
			);

		new Setting(containerEl)
			.setName(s.setLaterName)
			.setDesc(s.setLaterDesc)
			.addText((t) =>
				t.setValue(this.plugin.settings.laterTag).onChange(async (v) => {
					this.plugin.settings.laterTag = v.trim();
					await this.plugin.saveState();
				})
			);

		new Setting(containerEl)
			.setName(s.setExcludeName)
			.setDesc(s.setExcludeDesc)
			.addText((t) =>
				t.setValue(this.plugin.settings.excludeFolders).onChange(async (v) => {
					this.plugin.settings.excludeFolders = v.trim();
					await this.plugin.saveState();
				})
			);

		new Setting(containerEl)
			.setName(s.setPathName)
			.setDesc(s.setPathDesc)
			.addText((t) =>
				t.setValue(this.plugin.settings.cockpitNotePath).onChange(async (v) => {
					this.plugin.settings.cockpitNotePath = v.trim();
					await this.plugin.saveState();
				})
			);
	}
}

class CockpitBlock extends MarkdownRenderChild {
	constructor(containerEl: HTMLElement, private onUnloadCb: () => void) {
		super(containerEl);
	}
	onunload() {
		this.onUnloadCb();
	}
}
