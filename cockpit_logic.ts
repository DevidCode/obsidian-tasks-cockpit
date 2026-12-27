/**
 * Pure, testable logic for Tasks Cockpit v1.3.0:
 * - English / French localization
 * - Per-block options parsing (title, sort, tags, folder, upcoming, later)
 * - All-tasks mode (tags: * or empty) & folder include/exclude filtering
 * - Horizon categorization (inProgress / upcoming / later)
 * - Manual order vs due-date ascending sorting (never mutating manual order)
 * - Cross-horizon drag-and-drop line mutations (date & later tag)
 * - One-click due date & Tasks priority mutations
 * - Quick-add task line builder & instant search filter
 */

export type SortMode = "manual" | "due";
export type UiLanguage = "auto" | "en" | "fr";
export type ResolvedLanguage = "en" | "fr";
export type HorizonKey = "inProgress" | "upcoming" | "later";
export type PriorityEmoji = "🔺" | "⏫" | "🔼" | "🔽" | "⏬" | "";

export interface CockpitTaskLike {
	id: string;
	raw: string;
	due: string | null;
	isLater: boolean;
	diff: number | null;
	priority?: PriorityEmoji;
}

export interface BlockOptions {
	title?: string;
	sort?: SortMode;
	tags?: string;
	folders?: string;
	laterTag?: string;
	upcomingDays?: number;
}

export interface UiStrings {
	defaultTitle: string;
	loading: string;
	refresh: string;
	sortManual: string;
	sortDue: string;
	sortToggleTip: string;
	focusBtn: string;
	focusTip: string;
	focusBanner: string;
	filterPlaceholder: string;
	quickAddPlaceholder: string;
	quickAddBtn: string;
	quickAddTitle: string;
	quickAddDueNone: string;
	quickAddDueToday: string;
	quickAddDueTomorrow: string;
	quickAddEmptyNotice: string;
	quickAddCreated: (target: string) => string;
	dragLabel: string;
	dragDisabledTip: string;
	markDone: string;
	rescheduleTip: string;
	priorityTip: string;
	priorityHighest: string;
	priorityHigh: string;
	priorityMedium: string;
	priorityLow: string;
	priorityNone: string;
	menuToday: string;
	menuTomorrow: string;
	menuNextWeek: string;
	menuMoveLater: string;
	menuClearDate: string;
	secInProgress: string;
	secUpcoming: string;
	secLater: string;
	noDate: string;
	today: string;
	overdue: (days: number) => string;
	inDays: (days: number) => string;
	untitledTask: string;
	errorPrefix: string;
	cmdOpenCockpit: string;
	cmdWhatsNew: string;
	noticeSetPath: string;
	noticeNotFound: string;
	setLanguageName: string;
	setLanguageDesc: string;
	setDefaultSortName: string;
	setDefaultSortDesc: string;
	setTagsName: string;
	setTagsDesc: string;
	setIncludeFoldersName: string;
	setIncludeFoldersDesc: string;
	setUpcomingName: string;
	setUpcomingDesc: string;
	setLaterName: string;
	setLaterDesc: string;
	setExcludeName: string;
	setExcludeDesc: string;
	setPathName: string;
	setPathDesc: string;
	setQuickAddPathName: string;
	setQuickAddPathDesc: string;
	setShowReleaseNotesName: string;
	setShowReleaseNotesDesc: string;
	modalWhatsNewTitle: (version: string) => string;
	modalBenefitsHeading: string;
	modalHowToHeading: string;
	modalSummaryHeading: string;
	modalShowAfterUpdates: string;
	modalCloseBtn: string;
	modalFeedbackLink: string;
	modalSupportLink: string;
}

const STRINGS_EN: UiStrings = {
	defaultTitle: "🛫 Cockpit",
	loading: "Loading…",
	refresh: "Refresh",
	sortManual: "✋ Manual",
	sortDue: "📅 Due date",
	sortToggleTip: "Switch between manual drag order and due-date order",
	focusBtn: "🎯 Focus",
	focusTip: "Focus mode: show only your top 3 tasks",
	focusBanner: "Focus mode — showing your top 3 tasks",
	filterPlaceholder: "Filter tasks or #tags…",
	quickAddPlaceholder: "Add a task… (Enter)",
	quickAddBtn: "+",
	quickAddTitle: "Quick-add task",
	quickAddDueNone: "No date",
	quickAddDueToday: "Today",
	quickAddDueTomorrow: "Tomorrow",
	quickAddEmptyNotice: "Type a task first.",
	quickAddCreated: (target) => `Task added to ${target}`,
	dragLabel: "Drag to reorder or move to another horizon",
	dragDisabledTip: "Dragging is disabled while sorted by due date",
	markDone: "Mark as done",
	rescheduleTip: "Click to reschedule due date",
	priorityTip: "Click to change priority",
	priorityHighest: "🔺 Highest",
	priorityHigh: "⏫ High",
	priorityMedium: "🔼 Medium",
	priorityLow: "🔽 Low",
	priorityNone: "None (clear priority)",
	menuToday: "📅 Today",
	menuTomorrow: "📆 Tomorrow",
	menuNextWeek: "🗓️ In 7 days",
	menuMoveLater: "🟢 Move to Later",
	menuClearDate: "✕ Remove due date",
	secInProgress: "🔴 In progress",
	secUpcoming: "🟡 Upcoming",
	secLater: "🟢 Later",
	noDate: "no date",
	today: "today",
	overdue: (d) => `${d}d overdue`,
	inDays: (d) => `in ${d}d`,
	untitledTask: "(task)",
	errorPrefix: "⚠️ Error: ",
	cmdOpenCockpit: "Open the cockpit note",
	cmdWhatsNew: "Show What's New (release notes)",
	noticeSetPath: "Tasks Cockpit: set the cockpit note path in settings.",
	noticeNotFound: "Tasks Cockpit: note not found — ",
	setLanguageName: "Interface language",
	setLanguageDesc: "Auto follows Obsidian's language setting.",
	setDefaultSortName: "Default sort mode",
	setDefaultSortDesc:
		"Manual drag order (persisted) or due date ascending. Can be toggled per block.",
	setTagsName: "Tags to aggregate",
	setTagsDesc:
		"Tag prefixes (comma-separated), or leave empty / '*' to aggregate ALL open tasks in your vault.",
	setIncludeFoldersName: "Include folders (optional)",
	setIncludeFoldersDesc:
		"Restrict aggregation to specific folders (comma-separated prefixes). Leave empty for the whole vault.",
	setUpcomingName: "Upcoming threshold (days)",
	setUpcomingDesc: "Tasks due within this many days appear under Upcoming.",
	setLaterName: "Later tag",
	setLaterDesc: "Tasks carrying this tag always appear under Later.",
	setExcludeName: "Excluded folders",
	setExcludeDesc: "Folder prefixes to ignore (comma-separated). Example: Archive, Templates.",
	setPathName: "Cockpit note path",
	setPathDesc:
		"Vault-relative path opened by the 'Open the cockpit note' command (e.g. Inbox/Cockpit.md).",
	setQuickAddPathName: "Quick-add destination note (optional)",
	setQuickAddPathDesc:
		"Note where tasks added via '+' are appended. Defaults to the current note containing the cockpit.",
	setShowReleaseNotesName: "Show What's New after updates",
	setShowReleaseNotesDesc:
		"Display a summary modal once after updating Tasks Cockpit to a new version.",
	modalWhatsNewTitle: (v) => `✨ Tasks Cockpit v${v} — What's New`,
	modalBenefitsHeading: "Why this update matters",
	modalHowToHeading: "How to use it right now",
	modalSummaryHeading: "New in this release",
	modalShowAfterUpdates: "Show release notes once after future updates",
	modalCloseBtn: "Got it",
	modalFeedbackLink: "Feedback & ideas (GitHub)",
	modalSupportLink: "Support on Ko-fi",
};

const STRINGS_FR: UiStrings = {
	defaultTitle: "🛫 Cockpit",
	loading: "Chargement…",
	refresh: "Rafraîchir",
	sortManual: "✋ Manuel",
	sortDue: "📅 Par date",
	sortToggleTip: "Basculer entre l'ordre manuel et le tri par date d'échéance",
	focusBtn: "🎯 Focus",
	focusTip: "Mode Focus : affiche uniquement tes 3 tâches prioritaires",
	focusBanner: "Mode Focus — tes 3 tâches prioritaires uniquement",
	filterPlaceholder: "Filtrer tâches ou #tags…",
	quickAddPlaceholder: "Ajouter une tâche… (Entrée)",
	quickAddBtn: "+",
	quickAddTitle: "Ajout rapide d'une tâche",
	quickAddDueNone: "Sans date",
	quickAddDueToday: "Aujourd'hui",
	quickAddDueTomorrow: "Demain",
	quickAddEmptyNotice: "Saisis d'abord une tâche.",
	quickAddCreated: (target) => `Tâche ajoutée dans ${target}`,
	dragLabel: "Glisser pour réordonner ou changer d'horizon",
	dragDisabledTip: "Le glisser-déposer est désactivé pendant le tri par date",
	markDone: "Marquer fait",
	rescheduleTip: "Cliquer pour replanifier la date",
	priorityTip: "Cliquer pour changer la priorité",
	priorityHighest: "🔺 Critique",
	priorityHigh: "⏫ Haute",
	priorityMedium: "🔼 Moyenne",
	priorityLow: "🔽 Basse",
	priorityNone: "Aucune (retirer la priorité)",
	menuToday: "📅 Aujourd'hui",
	menuTomorrow: "📆 Demain",
	menuNextWeek: "🗓️ Dans 7 jours",
	menuMoveLater: "🟢 Déplacer dans Plus tard",
	menuClearDate: "✕ Retirer la date",
	secInProgress: "🔴 En cours",
	secUpcoming: "🟡 Prochainement",
	secLater: "🟢 Plus tard",
	noDate: "sans date",
	today: "aujourd'hui",
	overdue: (d) => `retard ${d} j`,
	inDays: (d) => `dans ${d} j`,
	untitledTask: "(tâche)",
	errorPrefix: "⚠️ Erreur : ",
	cmdOpenCockpit: "Ouvrir la note Cockpit",
	cmdWhatsNew: "Afficher les nouveautés (notes de version)",
	noticeSetPath: "Tasks Cockpit : renseigne le chemin de la note dans les réglages.",
	noticeNotFound: "Tasks Cockpit : note introuvable — ",
	setLanguageName: "Langue de l'interface",
	setLanguageDesc: "Auto suit la langue configurée dans Obsidian.",
	setDefaultSortName: "Mode de tri par défaut",
	setDefaultSortDesc:
		"Ordre manuel par glisser-déposer (persistant) ou date d'échéance croissante. Basculable par bloc.",
	setTagsName: "Tags à agréger",
	setTagsDesc:
		"Préfixes de tags (séparés par des virgules), ou laisse vide / '*' pour agréger TOUTES les tâches ouvertes.",
	setIncludeFoldersName: "Dossiers inclus (optionnel)",
	setIncludeFoldersDesc:
		"Limiter l'agrégation à certains dossiers (préfixes séparés par des virgules). Vide = tout le vault.",
	setUpcomingName: "Seuil « Prochainement » (jours)",
	setUpcomingDesc: "Une tâche due dans ce nombre de jours ou moins va dans « Prochainement ».",
	setLaterName: "Tag « Plus tard »",
	setLaterDesc: "Les tâches portant ce tag vont toujours dans « Plus tard ».",
	setExcludeName: "Dossiers exclus",
	setExcludeDesc: "Chemins ignorés (préfixes), séparés par des virgules. Ex : 5 Archive, 0 Inbox.",
	setPathName: "Note du Cockpit",
	setPathDesc:
		"Chemin de la note à ouvrir via la commande « Ouvrir la note Cockpit ». Ex : 0 Inbox/Cockpit.md",
	setQuickAddPathName: "Note de destination de l'ajout rapide (optionnel)",
	setQuickAddPathDesc:
		"Note où s'ajoutent les tâches saisies via '+'. Par défaut : la note contenant le cockpit.",
	setShowReleaseNotesName: "Afficher les nouveautés après mise à jour",
	setShowReleaseNotesDesc:
		"Affiche une fenêtre récapitulative une seule fois après chaque mise à jour du plugin.",
	modalWhatsNewTitle: (v) => `✨ Tasks Cockpit v${v} — Nouveautés`,
	modalBenefitsHeading: "Ce que cette mise à jour vous apporte",
	modalHowToHeading: "Comment l'utiliser dès maintenant",
	modalSummaryHeading: "Nouveautés en synthèse",
	modalShowAfterUpdates: "Afficher les nouveautés après les prochaines mises à jour",
	modalCloseBtn: "Compris",
	modalFeedbackLink: "Retours & idées (GitHub)",
	modalSupportLink: "Soutenir sur Ko-fi",
};

const DUE_RE = /📅\s*\d{4}-\d{2}-\d{2}/u;
const ID_RE = /\s*🆔\s*\S+/u;
const BLOCK_ID_RE = /\s\^[\w-]+\s*$/;
const PRIORITY_RE = /[🔺⏫🔼🔽⏬]/gu;

export function resolveLanguage(pref: UiLanguage, obsidianLocale?: string | null): ResolvedLanguage {
	if (pref === "fr") return "fr";
	if (pref === "en") return "en";
	const loc = (obsidianLocale ?? "").toLowerCase();
	return loc.startsWith("fr") ? "fr" : "en";
}

export function getUiStrings(lang: ResolvedLanguage): UiStrings {
	return lang === "fr" ? STRINGS_FR : STRINGS_EN;
}

export function formatDateYmd(d: Date): string {
	const y = d.getFullYear();
	const m = String(d.getMonth() + 1).padStart(2, "0");
	const day = String(d.getDate()).padStart(2, "0");
	return `${y}-${m}-${day}`;
}

export function addDaysYmd(base: Date, days: number): string {
	const copy = new Date(base.getFullYear(), base.getMonth(), base.getDate() + days);
	return formatDateYmd(copy);
}

export function parseCsv(csv: string): string[] {
	return csv
		.split(",")
		.map((s) => s.trim())
		.filter(Boolean);
}

export function matchesTagPrefix(tag: string, wanted: string): boolean {
	return tag === wanted || tag.startsWith(wanted + "/");
}

export function shouldIncludeByTags(lineTags: string[], wantedTagsCsv: string): boolean {
	const trimmed = wantedTagsCsv.trim();
	if (!trimmed || trimmed === "*") return true;
	const wanted = parseCsv(trimmed);
	if (wanted.length === 0 || wanted.includes("*")) return true;
	return lineTags.some((t) => wanted.some((w) => matchesTagPrefix(t, w)));
}

export function shouldIncludeByFolders(
	filePath: string,
	includeFoldersCsv: string,
	excludeFoldersCsv: string
): boolean {
	const excludes = parseCsv(excludeFoldersCsv);
	if (excludes.some((pre) => filePath === pre || filePath.startsWith(pre + "/"))) {
		return false;
	}
	const includes = parseCsv(includeFoldersCsv);
	if (includes.length === 0) return true;
	return includes.some((pre) => filePath === pre || filePath.startsWith(pre + "/"));
}

/**
 * Parses optional key: value lines inside a ```cockpit``` code block.
 * Supported keys: title, sort, tags, folder/folders, later, upcoming.
 */
export function parseBlockOptions(source: string): BlockOptions {
	const opts: BlockOptions = {};
	for (const rawLine of source.split("\n")) {
		const line = rawLine.trim();
		if (!line || line.startsWith("#")) continue;
		const colon = line.indexOf(":");
		if (colon === -1) continue;
		const key = line.slice(0, colon).trim().toLowerCase();
		const val = line.slice(colon + 1).trim();
		if (!val) continue;

		if (key === "title") {
			opts.title = val;
		} else if (key === "sort") {
			const lower = val.toLowerCase();
			if (lower === "due" || lower === "date") opts.sort = "due";
			else if (lower === "manual") opts.sort = "manual";
		} else if (key === "tags" || key === "tag") {
			opts.tags = val;
		} else if (key === "folder" || key === "folders") {
			opts.folders = val;
		} else if (key === "later" || key === "latertag") {
			opts.laterTag = val;
		} else if (key === "upcoming" || key === "upcomingdays") {
			const n = parseInt(val, 10);
			if (!Number.isNaN(n) && n > 0) opts.upcomingDays = n;
		}
	}
	return opts;
}

export function extractPriority(raw: string): PriorityEmoji {
	const m = raw.match(/[🔺⏫🔼🔽⏬]/u);
	return m ? (m[0] as PriorityEmoji) : "";
}

/** Inserts a token cleanly before `🆔 ...`, `^block-id`, or end of line. */
function insertBeforeMetadataTail(line: string, token: string): string {
	const trimmedRight = line.replace(/\s+$/, "");
	const idMatch = trimmedRight.match(/\s+🆔\s*\S+/u);
	if (idMatch && idMatch.index !== undefined) {
		return (
			trimmedRight.slice(0, idMatch.index) +
			` ${token}` +
			trimmedRight.slice(idMatch.index)
		);
	}
	const blockMatch = trimmedRight.match(BLOCK_ID_RE);
	if (blockMatch && blockMatch.index !== undefined) {
		return (
			trimmedRight.slice(0, blockMatch.index) +
			` ${token}` +
			trimmedRight.slice(blockMatch.index)
		);
	}
	return `${trimmedRight} ${token}`;
}

function normalizeLineSpaces(line: string): string {
	const indentMatch = line.match(/^(\s*)/);
	const indent = indentMatch ? indentMatch[1] : "";
	const rest = line.slice(indent.length).replace(/[ \t]{2,}/g, " ").trimEnd();
	return indent + rest;
}

export function updateTaskDueDate(line: string, newYmd: string | null): string {
	if (newYmd === null) {
		return normalizeLineSpaces(line.replace(DUE_RE, ""));
	}
	if (DUE_RE.test(line)) {
		return line.replace(DUE_RE, `📅 ${newYmd}`);
	}
	return normalizeLineSpaces(insertBeforeMetadataTail(line, `📅 ${newYmd}`));
}

export function updateTaskLaterTag(line: string, laterTag: string, add: boolean): string {
	const tag = laterTag.trim();
	if (!tag) return line;
	const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	const re = new RegExp(`(?:^|\\s)${escaped}(?:/[A-Za-z0-9_/-À-ÿ]+)?(?=\\s|$)`, "g");
	if (!add) {
		return normalizeLineSpaces(line.replace(re, ""));
	}
	if (re.test(line)) return line;
	return normalizeLineSpaces(insertBeforeMetadataTail(line, tag));
}

export function updateTaskPriority(line: string, priority: PriorityEmoji): string {
	const without = normalizeLineSpaces(line.replace(PRIORITY_RE, ""));
	if (!priority) return without;
	// Place priority before 📅 if present, else before 🆔 / tail
	const dueMatch = without.match(/\s+📅\s*\d{4}-\d{2}-\d{2}/u);
	if (dueMatch && dueMatch.index !== undefined) {
		return normalizeLineSpaces(
			without.slice(0, dueMatch.index) + ` ${priority}` + without.slice(dueMatch.index)
		);
	}
	return normalizeLineSpaces(insertBeforeMetadataTail(without, priority));
}

export function applyHorizonMove(
	line: string,
	target: HorizonKey,
	currentDiff: number | null,
	laterTag: string,
	todayYmd: string,
	tomorrowYmd: string,
	beyondUpcomingYmd: string
): string {
	let out = line;
	if (target === "inProgress") {
		out = updateTaskLaterTag(out, laterTag, false);
		if (currentDiff !== null && currentDiff > 0) {
			out = updateTaskDueDate(out, todayYmd);
		}
		return out;
	}
	if (target === "upcoming") {
		out = updateTaskLaterTag(out, laterTag, false);
		return updateTaskDueDate(out, tomorrowYmd);
	}
	// target === "later"
	if (laterTag.trim()) {
		return updateTaskLaterTag(out, laterTag, true);
	}
	return updateTaskDueDate(out, beyondUpcomingYmd);
}

export function buildQuickAddLine(
	text: string,
	aggregateTagsCsv: string,
	dueYmd: string | null
): string {
	const clean = text.trim();
	let line = `- [ ] ${clean}`;
	const trimmedTags = aggregateTagsCsv.trim();
	if (trimmedTags && trimmedTags !== "*") {
		const firstTag = parseCsv(trimmedTags)[0];
		if (firstTag && firstTag !== "*" && !clean.includes(firstTag)) {
			line += ` ${firstTag}`;
		}
	}
	if (dueYmd) {
		line += ` 📅 ${dueYmd}`;
	}
	return line;
}

export function matchesSearchFilter(raw: string, fileBasename: string, query: string): boolean {
	const q = query.trim().toLowerCase();
	if (!q) return true;
	return raw.toLowerCase().includes(q) || fileBasename.toLowerCase().includes(q);
}

export function categorizeTasks<T extends CockpitTaskLike>(tasks: T[], upcomingDays: number) {
	const inProgress: T[] = [];
	const upcoming: T[] = [];
	const later: T[] = [];
	for (const t of tasks) {
		if (t.isLater) later.push(t);
		else if (t.diff === null) inProgress.push(t);
		else if (t.diff <= 0) inProgress.push(t);
		else if (t.diff <= upcomingDays) upcoming.push(t);
		else later.push(t);
	}
	return { inProgress, upcoming, later };
}

/**
 * Sorts a section according to either manual persisted ID order or due date ascending.
 * Never mutates `manualOrder`.
 */
export function sortTasks<T extends CockpitTaskLike>(
	tasks: T[],
	manualOrder: string[],
	mode: SortMode
): T[] {
	const idx = new Map(manualOrder.map((id, i) => [id, i]));

	if (mode === "due") {
		return tasks.slice().sort((a, b) => {
			const aHas = a.diff !== null;
			const bHas = b.diff !== null;
			if (aHas && bHas) {
				if (a.diff !== b.diff) return (a.diff as number) - (b.diff as number);
			} else if (aHas !== bHas) {
				return aHas ? -1 : 1;
			}
			const ia = idx.has(a.id) ? (idx.get(a.id) as number) : 9e9;
			const ib = idx.has(b.id) ? (idx.get(b.id) as number) : 9e9;
			return ia - ib;
		});
	}

	return tasks.slice().sort((a, b) => {
		const ia = idx.has(a.id) ? (idx.get(a.id) as number) : -1;
		const ib = idx.has(b.id) ? (idx.get(b.id) as number) : -1;
		if (ia === -1 && ib === -1) return (a.diff ?? 9e9) - (b.diff ?? 9e9);
		if (ia === -1) return -1;
		if (ib === -1) return 1;
		return ia - ib;
	});
}

export function cleanTaskText(raw: string): string {
	let s = raw;
	s = s.replace(/^\s*[-*+]\s*\[[ ]\]\s*/, ""); // checkbox
	s = s.replace(/\*\([^)]*\)\*/g, ""); // provenance
	s = s.replace(/🔁[^📅⏳🛫➕✅🔺⏫🔼🔽⏬🆔⛔#]*/gu, ""); // recurrence -> badge
	s = s.replace(/[📅⏳🛫➕✅]\s*\d{4}-\d{2}-\d{2}/gu, ""); // Tasks dates
	s = s.replace(PRIORITY_RE, ""); // priority -> clickable badge
	s = s.replace(ID_RE, "").replace(/⛔\s*\S+/gu, ""); // id / dependencies
	s = s.replace(/#[A-Za-z0-9_/\-À-ÿ]+/g, ""); // tags
	s = s.replace(/\s{2,}/g, " ").trim();
	return s;
}

export function formatDueLabel(diff: number | null, strings: UiStrings): string {
	if (diff === null) return strings.noDate;
	if (diff < 0) return strings.overdue(-diff);
	if (diff === 0) return strings.today;
	return strings.inDays(diff);
}
