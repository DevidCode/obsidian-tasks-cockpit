import { ResolvedLanguage } from "./cockpit_logic";

export interface ReleaseNoteContent {
	benefits: string[];
	howTo: string[];
	summary: string[];
}

export interface LocalizedReleaseNotes {
	en: ReleaseNoteContent;
	fr: ReleaseNoteContent;
}

export const LATEST_RELEASE_NOTES: Record<string, LocalizedReleaseNotes> = {
	"1.3.0": {
		en: {
			benefits: [
				"Triage and reschedule your whole day in seconds without ever opening 10 different notes.",
				"Stay calm and focused on what truly matters by hiding backlog noise with Focus mode (Top 3) and collapsible sections.",
				"Works out of the box even if you don't tag every single task — aggregate all open tasks or filter by folder.",
			],
			howTo: [
				"Drag a task directly between sections (In progress ↔ Upcoming ↔ Later) to reschedule its due date or #someday tag in its source note.",
				"Click any due-date badge (e.g. '2d overdue') for a 1-click reschedule menu, or click the priority badge (🔺/⏫/🔼/🔽) to adjust priority.",
				"Use the '+ Add task' bar at the top of your cockpit to capture tasks instantly, or click '🎯 Focus' to show only your top 3 priorities.",
				"Want all open tasks without tags? Leave 'Tags to aggregate' empty (or set `tags: *` / `folder: Projects` inside any ```cockpit block).",
			],
			summary: [
				"Cross-horizon drag-and-drop (updates source note dates & later tag automatically)",
				"One-click due date reschedule menu & clickable Tasks priority badges (🔺 ⏫ 🔼 🔽)",
				"Inline '+ Add task' quick-capture bar directly inside the cockpit",
				"🎯 Focus mode (Top 3), instant text/#tag filter, and collapsible horizon sections",
				"All-tasks mode (tags: * or empty) and folder filtering (folder:)",
				"One-click Manual vs Due-date sort toggle & bilingual EN/FR interface",
			],
		},
		fr: {
			benefits: [
				"Triez et replanifiez votre journée en quelques secondes, sans jamais ouvrir 10 notes différentes.",
				"Gardez l'esprit clair sur l'essentiel grâce au mode 🎯 Focus (Top 3), au filtre instantané et aux sections repliables.",
				"Utilisable immédiatement même sans taguer chaque tâche : vous pouvez agréger toutes vos tâches ouvertes ou filtrer par dossier.",
			],
			howTo: [
				"Glissez une tâche directement d'une section à l'autre (En cours ↔ Prochainement ↔ Plus tard) : sa date 📅 ou son tag #someday est mis à jour automatiquement dans sa note source.",
				"Cliquez sur une date (ex. « retard 2 j ») pour replanifier en 1 clic, ou sur la pastille de priorité (🔺/⏫/🔼/🔽) pour ajuster la priorité.",
				"Utilisez la barre « + Ajouter une tâche » en haut du cockpit pour capturer une idée à la volée, ou cliquez sur « 🎯 Focus » pour ne garder que vos 3 priorités.",
				"Envie de voir toutes vos tâches sans tag obligatoire ? Laissez « Tags à agréger » vide (ou utilisez `tags: *` / `folder: Projets` dans un bloc ```cockpit).",
			],
			summary: [
				"Glisser-déposer inter-horizons avec mise à jour automatique de la note source",
				"Replanification en 1 clic sur la date & badges de priorité cliquables (🔺 ⏫ 🔼 🔽)",
				"Barre d'ajout rapide « + Ajouter une tâche » intégrée au cockpit",
				"Mode 🎯 Focus (Top 3), filtre instantané texte/#tag et sections repliables mémorisées",
				"Mode « Toutes les tâches » (`tags: *` ou vide) et filtrage par dossier (`folder:`)",
				"Bascule 1 clic Manuel / Par date & interface bilingue auto FR/EN",
			],
		},
	},
};

export function getReleaseNoteForVersion(
	version: string,
	lang: ResolvedLanguage
): ReleaseNoteContent | null {
	const entry = LATEST_RELEASE_NOTES[version] ?? Object.values(LATEST_RELEASE_NOTES)[0];
	if (!entry) return null;
	return lang === "fr" ? entry.fr : entry.en;
}
