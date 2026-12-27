# Tasks Cockpit

> 🇬🇧 **English** first · 🇫🇷 **Version française plus bas** → [aller à la version française](#francais)

A single, hand-orderable list of your vault tasks — your **cockpit**.

Tasks Cockpit gathers every open task carrying a chosen tag (e.g. `#todo` or `#perso`) from across your whole vault, groups them by due-date horizon, and lets you **reorder them by hand with drag-and-drop**. Your manual order **persists** across refreshes — and you can toggle **Due-date sort** in one click whenever you want a schedule view without losing your manual order.

![Tasks Cockpit: Manual drag-and-drop mode vs Due-date sort mode](docs/demo-cockpit.png)

## Why

Query-based task views (Tasks, Dataview) auto-aggregate but are **read-only** in order. Kanban boards let you drag cards but **don't** auto-fill from your vault. Tasks Cockpit gives you **both**: automatic aggregation **and** persistent manual ordering, in a plain list.

## Features

- **Auto-aggregation** — every open task carrying your tag(s), from across the whole vault.
- **Three horizons** — *In progress* (today + overdue + undated), *Upcoming* (within N days, configurable), *Later* (`#someday` + beyond).
- **Persistent drag-and-drop** — reorder tasks with the `⠿` handle; the order sticks across refreshes.
- **One-click Due-date sort toggle** — switch between `✋ Manual` and `📅 Due date` (oldest overdue first, undated at the bottom) right in the header without losing your manual order.
- **Multiple custom cockpits per vault** — pass optional parameters (`title`, `sort`, `tags`, `upcoming`, `later`) inside any `cockpit` code block to keep separate boards (e.g. `#work` vs `#personal`, or manual vs schedule side by side).
- **Check to complete** — ticks the task in its source note. Recurring tasks (`🔁`, via the [Tasks](https://publish.obsidian.md/tasks/) plugin) roll over automatically to their next occurrence.
- **Open source note** — the `↗` link jumps straight to the task's note at the right line.
- **Open-cockpit command** — run `Tasks Cockpit: Open the cockpit note` from the command palette (or assign a hotkey).
- **English & French UI** — follows Obsidian's language automatically (or pick your language in settings).
- **Desktop and mobile**, light and dark.

## Installation

Install directly from Obsidian's **Community Plugins** directory:
- Open **Settings → Community plugins → Browse** and search for **Tasks Cockpit**, or open [Tasks Cockpit in the Obsidian Community Directory](https://community.obsidian.md/plugins/task-cockpit).

## Usage

Add a code block anywhere in a note:

````markdown
```cockpit
```
````

Configure default tags, the "Upcoming" threshold, the "Later" tag, excluded folders, default sort mode, and interface language in **Settings → Tasks Cockpit**.

### Per-block options (multiple cockpits)

You can customize any individual `cockpit` block with optional `key: value` lines:

````markdown
```cockpit
title: 💼 Work Schedule
sort: due
tags: #work, #urgent
upcoming: 7
later: #backlog
```
````

| Option | Values | Default |
|---|---|---|
| `title` | Any text | `🛫 Cockpit` |
| `sort` | `manual` or `due` | Plugin setting (`manual`) |
| `tags` | Comma-separated tag prefixes | Plugin setting |
| `upcoming` | Positive integer (days) | Plugin setting (`10`) |
| `later` | Tag prefix | Plugin setting (`#someday`) |

### Opening the cockpit from the command palette

1. In **Settings → Tasks Cockpit**, set **Cockpit note path** (e.g. `Inbox/Cockpit.md`).
2. Open the command palette (**Cmd/Ctrl+P**) and run **Tasks Cockpit: Open the cockpit note**.
3. Optional: assign a hotkey in **Settings → Hotkeys**.

## How ordering persists — a note about `🆔`

To keep a task in the position you dragged it to — even after you edit or move its line — the plugin writes a small **stable identifier** at the end of each aggregated task line, using the [Tasks](https://publish.obsidian.md/tasks/) plugin's native format:

```markdown
- [ ] Call the plumber 📅 2026-07-12 #todo 🆔 tlc-a1b2
```

This `🆔 tlc-…` is hidden in the cockpit display and written **once** per task.

## Feedback & Support

- Found a bug or have a feature idea? [Open an issue on GitHub](https://github.com/DevidCode/obsidian-tasks-cockpit/issues).
- If Tasks Cockpit helps you stay focused every day, you can support its development on [Ko-fi](https://ko-fi.com/devidcode).

## License

[MIT](LICENSE) © DevidCode

---

<a id="francais"></a>

# 🇫🇷 Tasks Cockpit — Français

> 🇬🇧 La version anglaise est **en haut** de ce fichier → [go to English version](#tasks-cockpit)

Une liste unique et **réordonnable à la main** de toutes les tâches de ton coffre (vault) — ton **cockpit**.

Tasks Cockpit rassemble, depuis **tout ton vault**, chaque tâche ouverte portant un tag choisi (ex. `#perso` ou `#todo`), les regroupe par horizon d'échéance, et te laisse **les réordonner par glisser-déposer**. Ton ordre manuel **persiste** d'un rafraîchissement à l'autre, et un bouton en un clic permet de basculer en **tri par date d'échéance** sans jamais perdre ton ordre manuel.

## Nouveautés & fonctionnalités

- **Agrégation automatique** par préfixe de tag depuis tout le vault.
- **Trois horizons** : *En cours* (aujourd'hui + en retard + sans date), *Prochainement* (dans N jours), *Plus tard* (`#someday` + au-delà).
- **Glisser-déposer persistant** via la poignée `⠿`.
- **Bascule 1 clic `✋ Manuel` / `📅 Par date`** dans l'en-tête (les plus en retard en haut, sans date en bas, sans écraser l'ordre manuel).
- **Cockpits multiples par bloc** : surcharge `title`, `sort`, `tags`, `upcoming` et `later` directement dans le bloc ```` ```cockpit ````.
- **Cocher pour terminer** (récurrence `🔁` gérée via le plugin [Tasks](https://publish.obsidian.md/tasks/)) + lien source `↗` vers la ligne exacte.
- **Interface bilingue auto (Français / Anglais)** calée sur la langue d'Obsidian.
- **Bureau et mobile**, thème clair et sombre.

## Installation

Directement depuis le catalogue officiel d'Obsidian (**Paramètres → Plugins communautaires → Parcourir → Tasks Cockpit**) : https://community.obsidian.md/plugins/task-cockpit

## Soutien

Si Tasks Cockpit t'aide au quotidien, tu peux soutenir son développement sur [Ko-fi](https://ko-fi.com/devidcode).

## Licence

[MIT](LICENSE) © DevidCode
