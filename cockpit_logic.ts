/**
 * Pure, testable logic for Tasks Cockpit:
 * - English / French localization
 * - Per-block options parsing (sort, tags, upcoming, later, title)
 * - Horizon categorization (In progress / Upcoming / Later)
 * - Manual order vs due-date ascending sorting (preserving manual order untouched)
 * - Task text cleanup & due labels
 */

export type SortMode = "manual" | "due";
export type UiLanguage = "auto" | "en" | "fr";
export type ResolvedLanguage = "en" | "fr";

export interface CockpitTaskLike {
	id: string;
	raw: string;
	due: string | null;
	isLater: boolean;
	diff: number | null;
}

export interface BlockOptions {
	title?: string;
	sort?: SortMode;
	tags?: string;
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
	dragLabel: string;
	dragDisabledTip: string;
	markDone: string;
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
	noticeSetPath: string;
	noticeNotFound: string;
	setLanguageName: string;
	setLanguageDesc: string;
	setDefaultSortName: string;
	setDefaultSortDesc: string;
	setTagsName: string;
	setTagsDesc: string;
	setUpcomingName: string;
	setUpcomingDesc: string;
	setLaterName: string;
	setLaterDesc: string;
	setExcludeName: string;
	setExcludeDesc: string;
	setPathName: string;
	setPathDesc: string;
}

const STRINGS_EN: UiStrings = {
	defaultTitle: "🛫 Cockpit",
	loading: "Loading…",
	refresh: "Refresh",
	sortManual: "✋ Manual",
	sortDue: "📅 Due date",
	sortToggleTip: "Switch between manual drag order and due-date order",
	dragLabel: "Drag to reorder",
	dragDisabledTip: "Dragging is disabled while sorted by due date",
	markDone: "Mark as done",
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
	noticeSetPath: "Tasks Cockpit: set the cockpit note path in settings.",
	noticeNotFound: "Tasks Cockpit: note not found — ",
	setLanguageName: "Interface language",
	setLanguageDesc: "Auto follows Obsidian's language setting.",
	setDefaultSortName: "Default sort mode",
	setDefaultSortDesc:
		"Manual drag order (persisted) or due date ascending. Can be toggled per block.",
	setTagsName: "Tags to aggregate",
	setTagsDesc:
		"Open tasks matching these tag prefixes (comma-separated). Example: #todo also matches #todo/work.",
	setUpcomingName: "Upcoming threshold (days)",
	setUpcomingDesc: "Tasks due within this many days appear under Upcoming.",
	setLaterName: "Later tag",
	setLaterDesc: "Tasks carrying this tag always appear under Later.",
	setExcludeName: "Excluded folders",
	setExcludeDesc: "Folder prefixes to ignore (comma-separated). Example: Archive, Templates.",
	setPathName: "Cockpit note path",
	setPathDesc:
		"Vault-relative path opened by the 'Open the cockpit note' command (e.g. Inbox/Cockpit.md).",
};

const STRINGS_FR: UiStrings = {
	defaultTitle: "🛫 Cockpit",
	loading: "Chargement…",
	refresh: "Rafraîchir",
	sortManual: "✋ Manuel",
	sortDue: "📅 Par date",
	sortToggleTip: "Basculer entre l'ordre manuel et le tri par date d'échéance",
	dragLabel: "Glisser",
	dragDisabledTip: "Le glisser-déposer est désactivé pendant le tri par date",
	markDone: "Marquer fait",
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
	noticeSetPath: "Tasks Cockpit : renseigne le chemin de la note dans les réglages.",
	noticeNotFound: "Tasks Cockpit : note introuvable — ",
	setLanguageName: "Langue de l'interface",
	setLanguageDesc: "Auto suit la langue configurée dans Obsidian.",
	setDefaultSortName: "Mode de tri par défaut",
	setDefaultSortDesc:
		"Ordre manuel par glisser-déposer (persistant) ou date d'échéance croissante. Basculable par bloc.",
	setTagsName: "Tags à agréger",
	setTagsDesc:
		"Tâches à faire remonter (séparés par des virgules). Filtrage par préfixe : #perso ramène aussi #perso/routine.",
	setUpcomingName: "Seuil « Prochainement » (jours)",
	setUpcomingDesc: "Une tâche due dans ce nombre de jours ou moins va dans « Prochainement ».",
	setLaterName: "Tag « Plus tard »",
	setLaterDesc: "Les tâches portant ce tag vont toujours dans « Plus tard ».",
	setExcludeName: "Dossiers exclus",
	setExcludeDesc: "Chemins ignorés (préfixes), séparés par des virgules. Ex : 5 Archive, 0 Inbox.",
	setPathName: "Note du Cockpit",
	setPathDesc:
		"Chemin de la note à ouvrir via la commande « Ouvrir la note Cockpit ». Ex : 0 Inbox/Cockpit.md",
};

export function resolveLanguage(pref: UiLanguage, obsidianLocale?: string | null): ResolvedLanguage {
	if (pref === "fr") return "fr";
	if (pref === "en") return "en";
	const loc = (obsidianLocale ?? "").toLowerCase();
	return loc.startsWith("fr") ? "fr" : "en";
}

export function getUiStrings(lang: ResolvedLanguage): UiStrings {
	return lang === "fr" ? STRINGS_FR : STRINGS_EN;
}

/**
 * Parses optional key: value lines inside a ```cockpit``` code block.
 * Supported keys:
 *   title: My Work Cockpit
 *   sort: manual | due
 *   tags: #work, #urgent
 *   later: #someday
 *   upcoming: 7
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
		} else if (key === "later" || key === "latertag") {
			opts.laterTag = val;
		} else if (key === "upcoming" || key === "upcomingdays") {
			const n = parseInt(val, 10);
			if (!Number.isNaN(n) && n > 0) opts.upcomingDays = n;
		}
	}
	return opts;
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
 * - Manual mode: persisted IDs in order; newly seen tasks rise to the top (sorted by due date).
 * - Due-date mode: overdue/earliest first, farthest last; undated tasks stay at the bottom
 *   preserving their relative manual order. Never mutates `manualOrder`.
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
				return aHas ? -1 : 1; // dated tasks above undated tasks
			}
			// Tie-break (including among undated tasks): preserve manual order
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
	s = s.replace(/[🔺⏫🔼🔽⏬]/gu, ""); // priority
	s = s.replace(/🆔\s*\S+/gu, "").replace(/⛔\s*\S+/gu, ""); // id / dependencies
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
