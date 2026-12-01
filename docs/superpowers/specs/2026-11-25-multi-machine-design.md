# Hakoniwa Multi-Machine Support Design

**Date:** 2026-11-25  
**Status:** Approved

## Goal

Add full multi-machine support to Hakoniwa so users can:
1. Choose which running (`ready`) machine to create a new workspace/space or launch a new agent/terminal on.
2. See clear machine indicators on remote spaces, office room plates, and agent details.
3. Safely isolate spaces, teams, drag-and-drop, and auto-room lifecycle operations per machine so same-named spaces (e.g. `my-app` or `Free`) across machines never collide.

---

## Herdr API Context

From `hakoniwa/mods/hakoniwa/gpui-kit.d.ts`:
- `machines()` returns `{ name: string | null; layout: "loading" | "ready" | "unavailable" }[]` (`null` is the local computer; `"ready"` means running and available).
- `spaces()` returns `SpaceInfo[]`, where each space has `machine: string | null` and remote `id` / `tab` / `pane` values carry a `machine/` prefix.
- `space.new` accepts `{ name?, folder?, tab?, argv?, task?, machine?, focus? }`.
- `pickFolder()` is local-only (always opens the picker on the local computer).

---

## Architecture & Components

### 1. Machine Identity Helpers (`hakoniwa/mods/hakoniwa/actions.js`)

Add pure helpers:
- `machineOf(x)`: returns `string | null`. Checks `x?.machine ?? null`; if absent, inspects `x?.address` or `x?.id` for a `machine/` prefix (`s.includes("/") ? s.split("/")[0] : null`).
- `sameMachine(a, b)`: returns `(machineOf(a) ?? null) === (machineOf(b) ?? null)`.
- `hasRemoteMachines(list)`: returns `Array.isArray(list) && list.some((m) => m?.name != null)`.
- `selectableMachines(list)`: normalizes `machines()` into `[{ name, label, layout, ready }]`, where `name === null` has `label: "Local"` and `ready: layout === "ready"` (or `true` for local).

### 2. "New space (project)" Dialog (`hakoniwa/mods/hakoniwa/room.js` & `actions.js`)

- `openNewRoom` / `initRoomNew` reads `machines()`.
- When `hasRemoteMachines(list)` is `true`, render a **Machine** selector row (chips) above `Name`:
  - `Local` and any machine with `layout === "ready"` are clickable.
  - Machines with `layout === "loading"` or `"unavailable"` are rendered disabled with their status suffix (e.g., `server-2 (unavailable)`).
  - Default selection: active space's `machine` if `ready`, otherwise `Local` (`null`).
- When `hasRemoteMachines(list)` is `false`, hide the Machine selector row (existing layout unchanged).
- When a remote machine is selected:
  - Disable `Choose…` (`pickFolder`) with tooltip/note *"Local only"*.
  - Filter `recentFolders` to spaces on the selected machine (when `Local` is selected, include `view.json` recent folders as before; when remote is selected, only include folders from spaces on that machine).
- `newRoomPlan(form, spaceList)`:
  - Check duplicate room name only among spaces on the same machine (`sameMachine(s, { machine: form?.machine ?? null })`).
  - Include `machine` in `space.new` args when `form?.machine` is non-null.
- `newRoomHeight(recent, hasMachines)`: add height for the Machine row when `hasMachines` is true.

### 3. "New agent / New terminal" Dialog (`hakoniwa/mods/hakoniwa/launch.js` & `actions.js`)

- `openLaunch` / `initLaunch` reads `machines()` and stores `machines` and `machine` on `props` / `this.form`.
- When `hasRemoteMachines(machines)` is `true`:
  - In the `Project (room)` dropdown, remote spaces show their machine (e.g., `my-app · server-1`).
  - When an existing space is selected, `f.machine` locks to `space.machine` (read-only indicator).
  - When `New project` (`NEW_SPACE`) or `No space (Free)` (`FREE_SPACE`) is selected (and not `child` mode), show the **Machine** chip selector (`ready` selectable; `loading` / `unavailable` disabled).
  - In `Advanced -> Folder`, disable `Browse` when the effective target machine is remote (with tooltip *"Folder picker is local only"*).
- `launchPlan(form, spaceList)`:
  - Determine `targetMachine`: for existing space, `sp.machine ?? null`; for `NEW_SPACE` / `FREE_SPACE`, `form.machine ?? null`.
  - `NEW_SPACE`: pass `...(targetMachine ? { machine: targetMachine } : {})` to `space.new`.
  - `FREE_SPACE`: look up `FREE_NAME` space matching `sameMachine(s, { machine: targetMachine })`. If found, `tab.new`; if not, `space.new` with `name: FREE_NAME` and `...(targetMachine ? { machine: targetMachine } : {})`.
  - `child` (`hc run --parent`): runs on the leader's machine (`form.parent` already carries `machine/` prefix when remote).
- `launchHeight`: account for the Machine row when shown.

### 4. Collector & Office Floor (`hakoniwa/mods/hakoniwa/py/hakoniwa-collector.py` & `office.js`)

- **`hakoniwa-collector.py`**:
  - In `core_agent`: extract `machine = term.get('machine') or (address.split('/', 1)[0] if '/' in address else None)` and store `'machine': machine` in the agent dict.
  - In `island_of(agent)`: for `source == 'app'`, scope the island key by machine:
    - If `machine` is set and title is `Free` or empty: key `f'free:{machine}:{FREE_TITLE}'`, title `f'{FREE_TITLE} ({machine})'` (or keep `title = FREE_TITLE` and attach `'machine': machine` on the island).
    - If `machine` is set and title is non-empty: key `f'app:{machine}:{title}'`, title `title`, with `'machine': machine` preserved on the island summary in `assemble()`.
- **`office.js`**:
  - In `spaceForIsland(members, spaceList, isl)`: match `sameMachine(s, isl)` (or `sameMachine(s, member)`).
  - On room plates (`plate-${isl.key}`): when `isl.machine` (or the matched space's `machine`) is non-null, display a compact machine badge/prefix (e.g. `[server-1]`) on the plate and in its tooltip.

### 5. Left Panel, Detail Header & Auto-Room Rules (`panel.js`, `detail.js`, `actions.js`)

- **`panel.js`**:
  - `panelRows`: include `machine: sp.machine ?? null` on `kind: "space"` rows, and match terminals to spaces using `whereOf(t)[0] === sp.name && sameMachine(t, sp)`. Render a compact machine badge on remote space rows.
  - `dropTargets(agent, spaceList)`: filter out spaces where `!sameMachine(agent, s)`.
  - `dragPlanFor(agent, spaceId, free, spaceList)`: when `free` is true, look up `FREE_NAME` on `machineOf(agent)`.
- **`detail.js`**:
  - `detailHead`: include `a.machine` in the `info` tooltip string when non-null (e.g. `Herdr App · server-1 · project · 120 MB`).
- **`actions.js`**:
  - `tabIdFor(a, spaceList)`: match `s.name === a.space && sameMachine(s, a)`.
  - `roomsToRelease`, `roomRenames`: match `a.space === s.name && sameMachine(a, s)`.
  - `teamSpaceState`, `teamFixPlan`, `moveByLabelPlan`, `moveToFreePlan`, `freeSweepPlan`: scope space lookups and `space.new` (`Free`) to `machineOf(a)` so terminals are never moved or swept across machines.

---

## Testing Strategy

- Add/extend unit tests in `tests/` (Node `node --test` and Python `unittest` in `tests/test_collector.py`) covering:
  - `machineOf`, `sameMachine`, `hasRemoteMachines`, `selectableMachines`.
  - `newRoomPlan` with `machine` and per-machine duplicate name checks.
  - `launchPlan` with `NEW_SPACE` / `FREE_SPACE` on local vs remote machines.
  - `tabIdFor`, `spaceForIsland`, `moveByLabelPlan`, `teamSpaceState`, `freeSweepPlan`, `roomsToRelease` across multiple machines with identical space names.
  - `panelRows` and `dropTargets` with multi-machine spaces and terminals.
  - `hakoniwa-collector.py` `core_agent` and `island_of` with `machine/` prefixed addresses.
