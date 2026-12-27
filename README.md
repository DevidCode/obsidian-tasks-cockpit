# Tasks Cockpit

> 🇬🇧 **English** first · 🇫🇷 **Version française plus bas** → [aller à la version française](#francais)

A single, hand-orderable list of your vault tasks — your **daily flight cockpit**.

Tasks Cockpit gathers open tasks from across your whole vault (by tag, by folder, or **all open tasks**), groups them into three horizons, and lets you **triage, prioritize, reschedule, and execute** without ever jumping across 10 different notes.

![Tasks Cockpit: Manual drag-and-drop mode vs Due-date sort mode](docs/demo-cockpit.png)

**Full HD video walkthrough (1 min 28 s):** [Watch on YouTube (English)](https://youtu.be/07jXs53-v3Y) · [Regarder sur YouTube (Français)](https://youtu.be/WV_zYRhfvBs)

## Why

Query-based task views (Tasks, Dataview) auto-aggregate but are **read-only** in order. Kanban boards let you drag cards but **don't** auto-fill from your vault. Tasks Cockpit gives you **both** — plus live cross-horizon rescheduling, 1-click dates & priorities, quick-add capture, and Focus mode.

## Features

- **Flexible auto-aggregation** — aggregate by tag prefix (e.g. `#todo`), by folder (`folder: Projects`), or leave tags empty / `*` to include **all open tasks** in your vault.
- **Three horizons with collapsible sections** — *In progress* (today + overdue + undated), *Upcoming* (within N days), *Later* (`#someday` + beyond). Click any section header to collapse/expand.
- **Persistent drag-and-drop & cross-horizon rescheduling** — drag `⠿` to prioritize inside a section, or drag a task **directly into another horizon** to update its `📅` due date / `#someday` tag in its source note automatically.
- **1-click due date & priority menus** — click any date badge (`2d overdue`, `today`, `no date`) to reschedule (Today / Tomorrow / +7d / Later / Clear), or click the priority badge (`🔺 ⏫ 🔼 🔽`) to update priority in the source note.
- **Inline `+` quick-add bar** — capture new tasks directly inside the cockpit (with optional due preset) into your configured inbox or cockpit note.
- **🎯 Focus mode (Top 3) & instant filter** — show only your top 3 priorities to beat overwhelm, or click `🔍` to filter live by keyword or `#tag`.
- **One-click `✋ Manual` / `📅 Due date` toggle** — switch to a chronological schedule view at any time without losing your manual order.
- **Multiple custom cockpits per vault** — override `title`, `sort`, `tags`, `folder`, `upcoming`, `later` per `cockpit` block.
- **Recurring tasks (`🔁`)**, **source note jump (`↗`)**, **English & French UI**, **What's New modal**, **desktop & mobile**.

## Installation

Install directly from Obsidian's **Community Plugins** directory:
- **Settings → Community plugins → Browse → Tasks Cockpit**, or open [Tasks Cockpit in the Obsidian Community Directory](https://community.obsidian.md/plugins/task-cockpit).

## Usage

Add a code block anywhere in a note:

````markdown
```cockpit
```
````

### Per-block options (multiple cockpits)

````markdown
```cockpit
title: 💼 Work Schedule
sort: due
tags: *
folder: Projects/ClientA
upcoming: 7
later: #backlog
```
````

| Option | Values | Default |
|---|---|---|
| `title` | Any text | `🛫 Cockpit` |
| `sort` | `manual` or `due` | Plugin setting (`manual`) |
| `tags` | Comma-separated prefixes, or `*` for all tasks | Plugin setting |
| `folder` | Comma-separated folder prefixes | Plugin setting (whole vault) |
| `upcoming` | Positive integer (days) | Plugin setting (`10`) |
| `later` | Tag prefix | Plugin setting (`#someday`) |

## How ordering persists — a note about `🆔`

To keep a task in the exact position you dragged it to — even after editing or moving its line — the plugin writes a small stable identifier at the end of each aggregated task line (native [Tasks](https://publish.obsidian.md/tasks/) format):

```markdown
- [ ] Call the plumber 📅 2026-07-12 #todo 🆔 tlc-a1b2
```

This `🆔 tlc-…` is hidden in the cockpit view and written **once** per task.

## Feedback & Support

- Found a bug or have a feature idea? [Open an issue on GitHub](https://github.com/DevidCode/obsidian-tasks-cockpit/issues).
- If Tasks Cockpit helps you stay focused every day, you can support its development on [Ko-fi](https://ko-fi.com/devidcode).

## License

[MIT](LICENSE) © DevidCode

---

<a id="francais"></a>

# 🇫🇷 Tasks Cockpit — Français

> 🇬🇧 La version anglaise est **en haut** de ce fichier → [go to English version](#tasks-cockpit)

Une liste unique et **réordonnable à la main** de toutes les tâches de ton coffre (vault) — ton **poste de pilotage quotidien**.

**Vidéo de présentation Full HD (1 min 20 s) :** [Regarder sur YouTube (Français)](https://youtu.be/WV_zYRhfvBs) · [Watch on YouTube (English)](https://youtu.be/07jXs53-v3Y)

## Fonctionnalités clés

- **Agrégation souple** : par préfixe de tag (`#perso`, `#todo`), par dossier (`folder: Projets`), ou **toutes les tâches ouvertes** (`tags: *` ou champ vide).
- **Glisser-déposer persistant & inter-horizons** : réordonne avec `⠿`, ou glisse une tâche d'une section à l'autre (*En cours ↔ Prochainement ↔ Plus tard*) pour mettre à jour sa date `📅` ou `#someday` dans sa note source.
- **Replanification & priorité en 1 clic** : clique sur une date ou sur la pastille de priorité (`🔺 ⏫ 🔼 🔽`) pour modifier directement la note source.
- **Ajout rapide `+`**, **mode 🎯 Focus (Top 3)**, **filtre instantané `🔍`** et **sections repliables**.
- **Bascule 1 clic `✋ Manuel` / `📅 Par date`** sans perdre ton ordre manuel.
- **Cockpits multiples par bloc**, **interface auto FR/EN**, **bureau et mobile**.

## Installation & soutien

- Catalogue officiel : https://community.obsidian.md/plugins/task-cockpit
- Soutenir le développement sur [Ko-fi](https://ko-fi.com/devidcode) · [Licence MIT](LICENSE) © DevidCode
