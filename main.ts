import {
	App,
	Component,
	debounce,
	MarkdownRenderChild,
	MarkdownRenderer,
	Menu,
	Modal,
	Notice,
	Plugin,
	PluginSettingTab,
	Setting,
	SettingDefinitionItem,
	TFile,
	getLanguage,
	normalizePath,
	requireApiVersion,
} from "obsidian";
import Sortable from "sortablejs";
import {
	BlockOptions,
	HorizonKey,
	PriorityEmoji,
	ResolvedLanguage,
	SortMode,
	UiLanguage,
	UiStrings,
	addDaysYmd,
	applyHorizonMove,
	buildQuickAddLine,
	categorizeTasks,
	cleanTaskText,
	extractPriority,
	formatDateYmd,
	formatDueLabel,
	getUiStrings,
	matchesSearchFilter,
	matchesTagPrefix,
	parseBlockOptions,
	resolveLanguage,
	shouldIncludeByFolders,
	shouldIncludeByTags,
	sortTasks,
	updateTaskDueDate,
	updateTaskLaterTag,
	updateTaskPriority,
} from "./cockpit_logic";
import { getReleaseNoteForVersion } from "./release_notes";

// ── Settings ─────────────────────────────────────────────────────────────────
interface CockpitSettings {
	aggregateTags: string;
	includeFolders: string;
	upcomingDays: number;
	laterTag: string;
	excludeFolders: string;
	cockpitNotePath: string;
	quickAddNotePath: string;
	defaultSortMode: SortMode;
	language: UiLanguage;
	collapsedSections: Record<string, boolean>;
	showReleaseNotes: boolean;
	lastSeenVersion: string;
}

const DEFAULT_SETTINGS: CockpitSettings = {
	aggregateTags: "#todo",
	includeFolders: "",
	upcomingDays: 10,
	laterTag: "#someday",
	excludeFolders: "",
	cockpitNotePath: "",
	quickAddNotePath: "",
	defaultSortMode: "manual",
	language: "auto",
	collapsedSections: {},
	showReleaseNotes: true,
	lastSeenVersion: "",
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
	priority: PriorityEmoji;
}

interface BlockState {
	source: string;
	sourcePath: string;
	sortOverride?: SortMode;
	focusMode?: boolean;
	showQuickAdd?: boolean;
	showFilter?: boolean;
	filterQuery?: string;
	quickAddDue?: "none" | "today" | "tomorrow";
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
		if (requireApiVersion("1.8.7")) {
			return getLanguage() || navigator.language || "en";
		}
		return navigator.language || "en";
	} catch {
		return navigator.language || "en";
	}
}

function errMsg(e: unknown): string {
	return e instanceof Error ? e.message : String(e);
}

// ── Plugin ───────────────────────────────────────────────────────────────────
export default class CockpitPlugin extends Plugin {
	settings: CockpitSettings;
	order: string[] = [];
	private pendingIdWrites: { file: TFile; line: number; id: string }[] = [];
	private idWriteChain: Promise<void> | null = null;
	private activeBlocks = new Map<HTMLElement, BlockState>();
	private renderComps = new Map<HTMLElement, Component>();
	private lastRenderDay = "";
	private selfWriteAt = 0;
	private debouncedRefresh = debounce(() => this.refreshAll(), 700, false);

	getLang(): ResolvedLanguage {
		return resolveLanguage(this.settings.language, getObsidianLocale());
	}

	getStrings(): UiStrings {
		return getUiStrings(this.getLang());
	}

	async onload() {
		await this.loadState();

		this.registerMarkdownCodeBlockProcessor("cockpit", async (source, el, ctx) => {
			this.activeBlocks.set(el, { source, sourcePath: ctx.sourcePath });
			ctx.addChild(new CockpitBlock(el, () => this.disposeBlock(el)));
			await this.renderInto(el);
		});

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

		this.addCommand({
			id: "show-whats-new",
			name: this.getStrings().cmdWhatsNew,
			callback: () => this.openReleaseNotesModal(),
		});

		this.addSettingTab(new CockpitSettingTab(this.app, this));

		this.app.workspace.onLayoutReady(() => {
			void this.maybeShowReleaseNotes();
		});
	}

	private async maybeShowReleaseNotes() {
		const ver = this.manifest.version;
		if (!this.settings.showReleaseNotes) return;
		if (this.settings.lastSeenVersion === ver) return;
		if (!getReleaseNoteForVersion(ver, this.getLang())) return;

		this.settings.lastSeenVersion = ver;
		await this.saveState();
		this.openReleaseNotesModal();
	}

	openReleaseNotesModal() {
		new ReleaseNotesModal(this.app, this).open();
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
		if (!this.settings.collapsedSections || typeof this.settings.collapsedSections !== "object") {
			this.settings.collapsedSections = {};
		}
		this.order = Array.isArray(order) ? (order as string[]) : [];
	}

	async saveState() {
		await this.saveData(Object.assign({}, this.settings, { order: this.order }));
	}

	// ── Aggregation ──────────────────────────────────────────────────────────
	private genId(): string {
		return "tlc-" + Math.random().toString(36).slice(2, 8);
	}

	async collectTasks(blockOpts: BlockOptions): Promise<CockpitTask[]> {
		const wantedTagsCsv = blockOpts.tags ?? this.settings.aggregateTags;
		const includeFoldersCsv = blockOpts.folders ?? this.settings.includeFolders;
		const later = (blockOpts.laterTag ?? this.settings.laterTag).trim();

		const today = new Date();
		today.setHours(0, 0, 0, 0);

		this.pendingIdWrites = [];
		const out: CockpitTask[] = [];

		for (const file of this.app.vault.getMarkdownFiles()) {
			if (!shouldIncludeByFolders(file.path, includeFoldersCsv, this.settings.excludeFolders)) {
				continue;
			}

			const items = this.app.metadataCache.getFileCache(file)?.listItems;
			if (!items || !items.some((li) => li.task === " ")) continue;

			const lines = (await this.app.vault.cachedRead(file)).split("\n");

			for (const li of items) {
				if (li.task !== " ") continue;
				const lineNo = li.position.start.line;
				const raw = lines[lineNo] ?? "";

				const lineTags = raw.match(TAG_RE) ?? [];
				if (!shouldIncludeByTags(lineTags, wantedTagsCsv)) continue;

				const isLater = !!later && lineTags.some((t) => matchesTagPrefix(t, later));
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

				out.push({
					file,
					line: lineNo,
					raw,
					id,
					due,
					isLater,
					diff,
					priority: extractPriority(raw),
				});
			}
		}
		return out;
	}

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

	private injectId(line: string, id: string): string {
		if (ID_RE.test(line)) return line;
		const m = line.match(/\s\^[\w-]+\s*$/);
		if (m && m.index !== undefined) {
			return line.slice(0, m.index) + ` 🆔 ${id}` + line.slice(m.index);
		}
		return line.replace(/\s+$/, "") + ` 🆔 ${id}`;
	}

	// ── Task line mutations ──────────────────────────────────────────────────
	private async mutateTaskLine(t: CockpitTask, transform: (line: string) => string) {
		await this.app.vault.process(t.file, (data) => {
			const lines = data.split("\n");
			let idx = t.line;
			if (lines[idx] === undefined || !lines[idx].includes(t.id)) {
				idx = lines.findIndex((l) => l.includes(t.id));
			}
			if (idx < 0 || lines[idx] === undefined) return data;
			lines[idx] = transform(lines[idx]);
			return lines.join("\n");
		});
		this.selfWriteAt = Date.now();
	}

	private async appendQuickTask(
		text: string,
		dueChoice: "none" | "today" | "tomorrow",
		blockOpts: BlockOptions,
		sourcePath: string
	): Promise<boolean> {
		const strings = this.getStrings();
		const clean = text.trim();
		if (!clean) {
			new Notice(strings.quickAddEmptyNotice);
			return false;
		}
		const now = new Date();
		const dueYmd =
			dueChoice === "today"
				? formatDateYmd(now)
				: dueChoice === "tomorrow"
					? addDaysYmd(now, 1)
					: null;
		const wantedTags = blockOpts.tags ?? this.settings.aggregateTags;
		const taskLine = buildQuickAddLine(clean, wantedTags, dueYmd);

		const configuredPath = (this.settings.quickAddNotePath || "").trim();
		const targetPath = normalizePath(configuredPath || sourcePath || this.settings.cockpitNotePath);
		if (!targetPath) {
			new Notice(strings.noticeSetPath);
			return false;
		}

		let targetFile = this.app.vault.getAbstractFileByPath(targetPath);
		if (!(targetFile instanceof TFile)) {
			targetFile = await this.app.vault.create(targetPath, taskLine + "\n");
		} else {
			await this.app.vault.process(targetFile, (data) => {
				const sep = data.endsWith("\n") || data.length === 0 ? "" : "\n";
				return data + sep + taskLine + "\n";
			});
		}
		this.selfWriteAt = Date.now();
		new Notice(strings.quickAddCreated(targetPath));
		return true;
	}

	// ── Rendering ────────────────────────────────────────────────────────────
	async renderInto(el: HTMLElement) {
		const prev = this.renderComps.get(el);
		if (prev) prev.unload();
		const comp = new Component();
		comp.load();
		this.renderComps.set(el, comp);

		const state = this.activeBlocks.get(el) ?? { source: "", sourcePath: "" };
		const blockOpts = parseBlockOptions(state.source);
		const sortMode: SortMode =
			state.sortOverride ?? blockOpts.sort ?? this.settings.defaultSortMode ?? "manual";
		const upcomingDays = blockOpts.upcomingDays ?? this.settings.upcomingDays;
		const laterTag = (blockOpts.laterTag ?? this.settings.laterTag).trim();
		const focusMode = Boolean(state.focusMode);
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

		// Quick-add toggle
		const addBtn = actions.createEl("button", {
			cls: state.showQuickAdd ? "cockpit-tool-btn is-active" : "cockpit-tool-btn",
			text: strings.quickAddBtn,
		});
		addBtn.setAttr("aria-label", strings.quickAddTitle);
		addBtn.setAttr("title", strings.quickAddTitle);
		this.onClickLP(addBtn, () => {
			state.showQuickAdd = !state.showQuickAdd;
			this.activeBlocks.set(el, state);
			void this.renderInto(el);
		});

		// Filter toggle
		const filterBtn = actions.createEl("button", {
			cls:
				state.showFilter || state.filterQuery
					? "cockpit-tool-btn is-active"
					: "cockpit-tool-btn",
			text: "🔍",
		});
		filterBtn.setAttr("aria-label", strings.filterPlaceholder);
		filterBtn.setAttr("title", strings.filterPlaceholder);
		this.onClickLP(filterBtn, () => {
			state.showFilter = !state.showFilter;
			if (!state.showFilter) state.filterQuery = "";
			this.activeBlocks.set(el, state);
			void this.renderInto(el);
		});

		// Focus mode (Top 3)
		const focusBtn = actions.createEl("button", {
			cls: focusMode ? "cockpit-sort-toggle is-focus" : "cockpit-sort-toggle",
			text: strings.focusBtn,
		});
		focusBtn.setAttr("aria-label", strings.focusTip);
		focusBtn.setAttr("title", strings.focusTip);
		this.onClickLP(focusBtn, () => {
			state.focusMode = !focusMode;
			this.activeBlocks.set(el, state);
			void this.renderInto(el);
		});

		// Sort toggle (Manual / Due date)
		const sortBtn = actions.createEl("button", {
			cls: sortMode === "due" ? "cockpit-sort-toggle is-due" : "cockpit-sort-toggle",
			text: sortMode === "due" ? strings.sortDue : strings.sortManual,
		});
		sortBtn.setAttr("aria-label", strings.sortToggleTip);
		sortBtn.setAttr("title", strings.sortToggleTip);
		this.onClickLP(sortBtn, () => {
			state.sortOverride = sortMode === "manual" ? "due" : "manual";
			this.activeBlocks.set(el, state);
			void this.renderInto(el);
		});

		// Refresh button
		const btn = actions.createEl("button", { cls: "cockpit-refresh", text: "⟳" });
		btn.setAttr("aria-label", strings.refresh);
		btn.setAttr("title", strings.refresh);
		this.onClickLP(btn, () => this.renderInto(el));

		// Optional inline quick-add bar
		if (state.showQuickAdd) {
			const bar = root.createDiv({ cls: "cockpit-bar" });
			const input = bar.createEl("input", {
				cls: "cockpit-input",
				type: "text",
				placeholder: strings.quickAddPlaceholder,
			});
			const dueSel = bar.createEl("select", { cls: "cockpit-select" });
			dueSel.createEl("option", { value: "none", text: strings.quickAddDueNone });
			dueSel.createEl("option", { value: "today", text: strings.quickAddDueToday });
			dueSel.createEl("option", { value: "tomorrow", text: strings.quickAddDueTomorrow });
			dueSel.value = state.quickAddDue ?? "none";
			dueSel.addEventListener("change", () => {
				state.quickAddDue = dueSel.value as "none" | "today" | "tomorrow";
			});

			const submit = async () => {
				const ok = await this.appendQuickTask(
					input.value,
					(dueSel.value as "none" | "today" | "tomorrow") || "none",
					blockOpts,
					state.sourcePath
				);
				if (ok) {
					input.value = "";
					void this.renderInto(el);
				}
			};

			const stopEvt = (e: Event) => e.stopPropagation();
			input.addEventListener("mousedown", stopEvt);
			input.addEventListener("click", stopEvt);
			dueSel.addEventListener("mousedown", stopEvt);
			dueSel.addEventListener("click", stopEvt);
			input.addEventListener("keydown", (e) => {
				e.stopPropagation();
				if (e.key === "Enter") {
					e.preventDefault();
					void submit();
				}
			});

			const goBtn = bar.createEl("button", { cls: "cockpit-bar-btn", text: "↵" });
			this.onClickLP(goBtn, submit);
		}

		// Optional inline instant filter bar
		if (state.showFilter || state.filterQuery) {
			const bar = root.createDiv({ cls: "cockpit-bar" });
			const fInput = bar.createEl("input", {
				cls: "cockpit-input",
				type: "text",
				placeholder: strings.filterPlaceholder,
				value: state.filterQuery ?? "",
			});
			const stopEvt = (e: Event) => e.stopPropagation();
			fInput.addEventListener("mousedown", stopEvt);
			fInput.addEventListener("click", stopEvt);
			fInput.addEventListener("keydown", stopEvt);
			fInput.addEventListener("input", () => {
				state.filterQuery = fInput.value;
				this.activeBlocks.set(el, state);
				void this.renderTaskListOnly(body, el, blockOpts, sortMode, upcomingDays, laterTag, focusMode, state.filterQuery, strings, comp);
			});
		}

		const body = root.createDiv({ cls: "cockpit-body" });
		body.setText(strings.loading);

		await this.renderTaskListOnly(
			body,
			el,
			blockOpts,
			sortMode,
			upcomingDays,
			laterTag,
			focusMode,
			state.filterQuery ?? "",
			strings,
			comp
		);
	}

	private async renderTaskListOnly(
		body: HTMLElement,
		el: HTMLElement,
		blockOpts: BlockOptions,
		sortMode: SortMode,
		upcomingDays: number,
		laterTag: string,
		focusMode: boolean,
		filterQuery: string,
		strings: UiStrings,
		comp: Component
	) {
		try {
			const allTasks = await this.collectTasks(blockOpts);
			try {
				await this.applyIdWrites();
			} catch (e) {
				console.error("Tasks Cockpit — ID write failed:", e);
			}

			const filtered = filterQuery.trim()
				? allTasks.filter((t) => matchesSearchFilter(t.raw, t.file.basename, filterQuery))
				: allTasks;

			const taskMap = new Map(filtered.map((t) => [t.id, t]));
			body.empty();
			const rerender = () => {
				void this.renderInto(el);
			};

			const cat = categorizeTasks(filtered, upcomingDays);

			if (focusMode) {
				body.createDiv({ cls: "cockpit-focus-banner", text: strings.focusBanner });
				const top3 = sortTasks(cat.inProgress, this.order, sortMode).slice(0, 3);
				await this.renderSection(
					body,
					"inProgress",
					strings.secInProgress,
					top3,
					rerender,
					comp,
					sortMode,
					strings,
					taskMap,
					laterTag,
					upcomingDays,
					false
				);
			} else {
				await this.renderSection(
					body,
					"inProgress",
					strings.secInProgress,
					sortTasks(cat.inProgress, this.order, sortMode),
					rerender,
					comp,
					sortMode,
					strings,
					taskMap,
					laterTag,
					upcomingDays,
					true
				);
				await this.renderSection(
					body,
					"upcoming",
					strings.secUpcoming,
					sortTasks(cat.upcoming, this.order, sortMode),
					rerender,
					comp,
					sortMode,
					strings,
					taskMap,
					laterTag,
					upcomingDays,
					true
				);
				await this.renderSection(
					body,
					"later",
					strings.secLater,
					sortTasks(cat.later, this.order, sortMode),
					rerender,
					comp,
					sortMode,
					strings,
					taskMap,
					laterTag,
					upcomingDays,
					true
				);
			}

			this.lastRenderDay = this.todayStr();
		} catch (e) {
			body.empty();
			body.createDiv({ cls: "cockpit-error", text: strings.errorPrefix + errMsg(e) });
			console.error("Tasks Cockpit — render failed:", e);
		}
	}

	private async renderSection(
		root: HTMLElement,
		horizonKey: HorizonKey,
		title: string,
		tasks: CockpitTask[],
		rerender: () => void,
		comp: Component,
		sortMode: SortMode,
		strings: UiStrings,
		taskMap: Map<string, CockpitTask>,
		laterTag: string,
		upcomingDays: number,
		allowCollapse: boolean
	) {
		const isCollapsed = allowCollapse && Boolean(this.settings.collapsedSections[horizonKey]);
		const sec = root.createDiv({ cls: "cockpit-section" });

		const titleEl = sec.createDiv({
			cls: allowCollapse ? "cockpit-section-title is-collapsible" : "cockpit-section-title",
			text: `${allowCollapse ? (isCollapsed ? "▸ " : "▾ ") : ""}${title} (${tasks.length})`,
		});
		if (allowCollapse) {
			this.onClickLP(titleEl, async () => {
				this.settings.collapsedSections[horizonKey] = !isCollapsed;
				await this.saveState();
				rerender();
			});
		}

		if (isCollapsed) return;

		const ul = sec.createEl("ul", {
			cls: tasks.length ? "cockpit-list" : "cockpit-list is-empty",
		});
		ul.dataset.horizon = horizonKey;

		if (!tasks.length) {
			sec.createDiv({ cls: "cockpit-empty", text: "—" });
		}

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
			grip.setAttr(
				"title",
				sortMode === "due" ? strings.dragDisabledTip : strings.dragLabel
			);

			const box = li.createSpan({ cls: "cockpit-box", text: "▢" });
			box.setAttr("aria-label", strings.markDone);
			this.onClickLP(box, async () => {
				box.setText("☑");
				await this.completeTask(t);
				rerender();
			});

			// Clickable priority badge (🔺 ⏫ 🔼 🔽 or subtle trigger on hover)
			const prio = li.createSpan({
				cls: t.priority ? "cockpit-prio" : "cockpit-prio is-empty",
				text: t.priority || "◦",
			});
			prio.setAttr("aria-label", strings.priorityTip);
			prio.setAttr("title", strings.priorityTip);
			this.onClickLP(prio, (evt) => this.openPriorityMenu(evt, t, strings, rerender));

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
			const dueEl = li.createSpan({ cls: dueCls, text: formatDueLabel(t.diff, strings) });
			dueEl.setAttr("aria-label", strings.rescheduleTip);
			dueEl.setAttr("title", strings.rescheduleTip);
			this.onClickLP(dueEl, (evt) =>
				this.openDueMenu(evt, t, laterTag, upcomingDays, strings, rerender)
			);

			const src = li.createEl("a", { cls: "cockpit-src", text: "↗" });
			src.setAttr("aria-label", t.file.basename);
			src.setAttr("title", t.file.basename);
			this.onClickLP(src, () => this.openTask(t));
		}

		if (sortMode === "manual") {
			Sortable.create(ul, {
				group: "cockpit-horizons",
				handle: ".cockpit-grip",
				animation: 150,
				ghostClass: "cockpit-ghost",
				onEnd: (evt) => {
					void (async () => {
						await this.persistOrder(root);
						if (evt.from !== evt.to) {
							const movedId = evt.item.dataset.id;
							const targetHorizon = evt.to.dataset.horizon as HorizonKey | undefined;
							const movedTask = movedId ? taskMap.get(movedId) : undefined;
							if (movedTask && targetHorizon) {
								const now = new Date();
								const todayYmd = formatDateYmd(now);
								const tomorrowYmd = addDaysYmd(now, 1);
								const beyondYmd = addDaysYmd(now, upcomingDays + 1);
								await this.mutateTaskLine(movedTask, (line) =>
									applyHorizonMove(
										line,
										targetHorizon,
										movedTask.diff,
										laterTag,
										todayYmd,
										tomorrowYmd,
										beyondYmd
									)
								);
								rerender();
							}
						}
					})();
				},
			});
		}
	}

	private openDueMenu(
		evt: MouseEvent,
		t: CockpitTask,
		laterTag: string,
		upcomingDays: number,
		strings: UiStrings,
		rerender: () => void
	) {
		const menu = new Menu();
		const now = new Date();
		const setDate = async (ymd: string | null) => {
			await this.mutateTaskLine(t, (line) => {
				let out = updateTaskLaterTag(line, laterTag, false);
				out = updateTaskDueDate(out, ymd);
				return out;
			});
			rerender();
		};

		menu.addItem((item) =>
			item.setTitle(strings.menuToday).onClick(() => void setDate(formatDateYmd(now)))
		);
		menu.addItem((item) =>
			item.setTitle(strings.menuTomorrow).onClick(() => void setDate(addDaysYmd(now, 1)))
		);
		menu.addItem((item) =>
			item.setTitle(strings.menuNextWeek).onClick(() => void setDate(addDaysYmd(now, 7)))
		);
		menu.addSeparator();
		menu.addItem((item) =>
			item.setTitle(strings.menuMoveLater).onClick(async () => {
				await this.mutateTaskLine(t, (line) =>
					applyHorizonMove(
						line,
						"later",
						t.diff,
						laterTag,
						formatDateYmd(now),
						addDaysYmd(now, 1),
						addDaysYmd(now, upcomingDays + 1)
					)
				);
				rerender();
			})
		);
		if (t.due) {
			menu.addItem((item) =>
				item.setTitle(strings.menuClearDate).onClick(() => void setDate(null))
			);
		}
		menu.showAtMouseEvent(evt);
	}

	private openPriorityMenu(
		evt: MouseEvent,
		t: CockpitTask,
		strings: UiStrings,
		rerender: () => void
	) {
		const menu = new Menu();
		const choices: Array<[PriorityEmoji, string]> = [
			["🔺", strings.priorityHighest],
			["⏫", strings.priorityHigh],
			["🔼", strings.priorityMedium],
			["🔽", strings.priorityLow],
			["", strings.priorityNone],
		];
		for (const [emoji, label] of choices) {
			menu.addItem((item) =>
				item.setTitle(label).onClick(async () => {
					await this.mutateTaskLine(t, (line) => updateTaskPriority(line, emoji));
					rerender();
				})
			);
		}
		menu.showAtMouseEvent(evt);
	}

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

// ── What's New Modal ─────────────────────────────────────────────────────────
class ReleaseNotesModal extends Modal {
	constructor(app: App, private plugin: CockpitPlugin) {
		super(app);
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass("cockpit-whatsnew-modal");

		const s = this.plugin.getStrings();
		const lang = this.plugin.getLang();
		const ver = this.plugin.manifest.version;
		const note = getReleaseNoteForVersion(ver, lang);

		contentEl.createEl("h2", { text: s.modalWhatsNewTitle(ver) });

		const support = contentEl.createDiv({ cls: "cockpit-whatsnew-support" });
		support.createEl("p", {
			cls: "cockpit-whatsnew-support-text",
			text: lang === "fr"
				? "Ce plugin est gratuit et open source. S'il vous fait gagner du temps, vous pouvez soutenir son développement :"
				: "This plugin is free and open source. If it saves you time, you can support development:",
		});
		const actions = support.createDiv({ cls: "cockpit-whatsnew-support-actions" });
		const kofi = actions.createEl("a", {
			text: s.modalSupportLink,
			cls: "cockpit-whatsnew-kofi-btn",
			href: "https://ko-fi.com/devidcode",
		});
		kofi.target = "_blank";
		kofi.rel = "noopener noreferrer";

		const yt = actions.createEl("a", {
			text: "YouTube @DevidCode",
			cls: "cockpit-whatsnew-secondary-link",
			href: "https://www.youtube.com/@DevidCode",
		});
		yt.target = "_blank";
		yt.rel = "noopener noreferrer";

		const gh = actions.createEl("a", {
			text: s.modalFeedbackLink,
			cls: "cockpit-whatsnew-secondary-link",
			href: "https://github.com/DevidCode/obsidian-tasks-cockpit/issues",
		});
		gh.target = "_blank";
		gh.rel = "noopener noreferrer";

		if (note) {
			contentEl.createEl("h3", { text: s.modalBenefitsHeading });
			const benUl = contentEl.createEl("ul");
			for (const line of note.benefits) benUl.createEl("li", { text: line });

			contentEl.createEl("h3", { text: s.modalHowToHeading });
			const howOl = contentEl.createEl("ol");
			for (const line of note.howTo) howOl.createEl("li", { text: line });

			contentEl.createEl("h3", { text: s.modalSummaryHeading });
			const sumUl = contentEl.createEl("ul");
			for (const line of note.summary) sumUl.createEl("li", { text: line });
		}

		new Setting(contentEl).setName(s.modalShowAfterUpdates).addToggle((t) =>
			t.setValue(this.plugin.settings.showReleaseNotes).onChange(async (v) => {
				this.plugin.settings.showReleaseNotes = v;
				await this.plugin.saveState();
			})
		);

		const footer = contentEl.createDiv({ cls: "cockpit-whatsnew-footer" });
		const closeBtn = footer.createEl("button", {
			text: s.modalCloseBtn,
			cls: "mod-cta",
		});
		closeBtn.addEventListener("click", () => this.close());
	}

	onClose() {
		this.contentEl.empty();
	}
}

// ── Settings tab ─────────────────────────────────────────────────────────────
class CockpitSettingTab extends PluginSettingTab {
	plugin: CockpitPlugin;

	constructor(app: App, plugin: CockpitPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	getControlValue(key: string): unknown {
		return this.plugin.settings[key as keyof CockpitSettings];
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		const trimmedKeys = new Set([
			"aggregateTags",
			"includeFolders",
			"laterTag",
			"excludeFolders",
			"cockpitNotePath",
			"quickAddNotePath",
		]);
		const nextVal = trimmedKeys.has(key)
			? (typeof value === "string" ? value.trim() : "")
			: value;
		(this.plugin.settings as unknown as Record<string, unknown>)[key] = nextVal;
		await this.plugin.saveState();
		if (key === "language" || key === "defaultSortMode") {
			this.plugin.refreshAll();
		}
		if (key === "language") {
			if (requireApiVersion("1.13.0")) {
				this.update();
			}
		}
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		const s = this.plugin.getStrings();
		return [
			{
				name: s.setLanguageName,
				desc: s.setLanguageDesc,
				control: {
					type: "dropdown",
					key: "language",
					options: {
						auto: "Auto (Obsidian)",
						en: "English",
						fr: "Français",
					},
				},
			},
			{
				name: s.setDefaultSortName,
				desc: s.setDefaultSortDesc,
				control: {
					type: "dropdown",
					key: "defaultSortMode",
					options: {
						manual: s.sortManual,
						due: s.sortDue,
					},
				},
			},
			{
				name: s.setTagsName,
				desc: s.setTagsDesc,
				control: {
					type: "text",
					key: "aggregateTags",
					placeholder: "#todo or * for all tasks",
				},
			},
			{
				name: s.setIncludeFoldersName,
				desc: s.setIncludeFoldersDesc,
				control: {
					type: "text",
					key: "includeFolders",
					placeholder: "Projects, Work",
				},
			},
			{
				name: s.setUpcomingName,
				desc: s.setUpcomingDesc,
				control: {
					type: "number",
					key: "upcomingDays",
					min: 1,
					defaultValue: DEFAULT_SETTINGS.upcomingDays,
				},
			},
			{
				name: s.setLaterName,
				desc: s.setLaterDesc,
				control: { type: "text", key: "laterTag" },
			},
			{
				name: s.setExcludeName,
				desc: s.setExcludeDesc,
				control: { type: "text", key: "excludeFolders" },
			},
			{
				name: s.setPathName,
				desc: s.setPathDesc,
				control: { type: "text", key: "cockpitNotePath" },
			},
			{
				name: s.setQuickAddPathName,
				desc: s.setQuickAddPathDesc,
				control: {
					type: "text",
					key: "quickAddNotePath",
					placeholder: "Inbox/Tasks.md",
				},
			},
			{
				name: s.setShowReleaseNotesName,
				desc: s.setShowReleaseNotesDesc,
				control: { type: "toggle", key: "showReleaseNotes" },
			},
		];
	}

	display(): void {
		this.renderLegacy();
	}

	private renderLegacy(): void {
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
						this.renderLegacy();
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
				t
					.setPlaceholder("#todo or * for all tasks")
					.setValue(this.plugin.settings.aggregateTags)
					.onChange(async (v) => {
						this.plugin.settings.aggregateTags = v.trim();
						await this.plugin.saveState();
					})
			);

		new Setting(containerEl)
			.setName(s.setIncludeFoldersName)
			.setDesc(s.setIncludeFoldersDesc)
			.addText((t) =>
				t
					.setPlaceholder("Projects, Work")
					.setValue(this.plugin.settings.includeFolders)
					.onChange(async (v) => {
						this.plugin.settings.includeFolders = v.trim();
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

		new Setting(containerEl)
			.setName(s.setQuickAddPathName)
			.setDesc(s.setQuickAddPathDesc)
			.addText((t) =>
				t
					.setPlaceholder("Inbox/Tasks.md")
					.setValue(this.plugin.settings.quickAddNotePath)
					.onChange(async (v) => {
						this.plugin.settings.quickAddNotePath = v.trim();
						await this.plugin.saveState();
					})
			);

		new Setting(containerEl)
			.setName(s.setShowReleaseNotesName)
			.setDesc(s.setShowReleaseNotesDesc)
			.addToggle((t) =>
				t.setValue(this.plugin.settings.showReleaseNotes).onChange(async (v) => {
					this.plugin.settings.showReleaseNotes = v;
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
