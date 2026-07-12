# Tasks Cockpit

A single, hand-orderable list of your vault tasks — your **cockpit**.

Tasks Cockpit gathers every open task carrying a chosen tag (e.g. `#perso`) from
across your whole vault, groups them by due-date horizon, and lets you **reorder
them by hand with drag-and-drop**. Your manual order **persists** across
refreshes — something a plain query view can't do. The list refreshes itself
automatically.

## Why

Query-based task views (Tasks, Dataview) auto-aggregate but are **read-only** in
order. Kanban boards let you drag cards but **don't** auto-fill from your vault.
Tasks Cockpit gives you **both**: automatic aggregation **and** persistent manual
ordering, in a plain list.

## Features

- **Auto-aggregation** — every open task with your tag(s), from the whole vault.
- **Three horizons** — *In progress* (today + overdue + undated), *Upcoming*
  (within N days, configurable), *Later* (`#someday` + beyond).
- **Drag-and-drop reordering** via a handle (⠿), and the order **sticks**.
- **Check to complete** — ticks the task in its source note. Recurring tasks
  (`🔁`, via the [Tasks](https://publish.obsidian.md/tasks/) plugin) roll over to
  their next occurrence.
- **Open source** — the ↗ link jumps to the task's note at the right line.
- **Auto-refresh** — updates when a task changes and when the day rolls over.
- **Desktop and mobile**, light and dark.

## Usage

Add a code block anywhere in a note:

    ```cockpit
    ```

It renders the cockpit. Configure the tag, the "Upcoming" threshold, the
"Later" tag and excluded folders in **Settings → Tasks Cockpit**.

## How ordering persists — a note about `🆔`

To keep a task in the position you dragged it to — even after you edit or move
its line — the plugin writes a small **stable identifier** at the end of each
aggregated task line, using the [Tasks](https://publish.obsidian.md/tasks/)
plugin's native format:

    - [ ] Call the plumber 📅 2026-07-12 #perso 🆔 tlc-a1b2

This `🆔 tlc-…` is **hidden** in the cockpit display. It is written **once** per
task, the first time the task appears in a cockpit.

## Live Preview note

A code block shows its **raw source** while your cursor is inside it — this is
standard Obsidian behavior. Click elsewhere, or use **Reading view**, to see the
rendered cockpit.

## Installation

Until it is in the community directory, install with
[BRAT](https://github.com/TfTHacker/obsidian42-brat): add this repository, or
copy `main.js`, `manifest.json` and `styles.css` into
`<vault>/.obsidian/plugins/task-cockpit/`.

## License

[MIT](LICENSE) © David Feliciano
