# Multi-Machine Support Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add full multi-machine support to Hakoniwa: machine selection in New Space and New Agent/Terminal dialogs, machine badges in UI, and machine-scoped identity/operations across JS and Python.

**Architecture:** Extract pure machine identity helpers (`machineOf`, `sameMachine`, `hasRemoteMachines`, `selectableMachines`) in `actions.js` and scope all space/agent lookups, auto-room rules, and drag-and-drop by machine. Surface `herdr.machines()` in `room.js` and `launch.js` when remote machines exist, and propagate `machine` through `hakoniwa-collector.py`, `office.js`, `panel.js`, and `detail.js`.

**Tech Stack:** ES Modules (GPUI-kit / Herdr Mod API), Python 3.10+ (`hakoniwa-collector.py`), Node test runner / Python `unittest` (`tests/run.sh`).

## Global Constraints

- `machines()` returns `{ name: string | null; layout: "loading" | "ready" | "unavailable" }[]` (`null` = Local).
- Remote space/tab/pane/terminal IDs/addresses carry a `machine/` prefix; `SpaceInfo` also has `machine: string | null`.
- `space.new` accepts `{ name?, folder?, tab?, argv?, task?, machine?, focus? }`.
- `pickFolder()` is local-only; disable/note when a remote machine is selected.
- When only `Local` exists (`!hasRemoteMachines(list)`), hide the machine selector in `New space` and `New agent`.
- Preserve all existing comments and docstrings unrelated to changes.

---

### Task 1: Machine Identity Helpers & Scoped Action Plans (`actions.js`)

**Files:**
- Modify: `hakoniwa/mods/hakoniwa/actions.js`
- Test: `tests/multi-machine.test.mjs`

**Interfaces:**
- Produces:
  - `machineOf(x): string | null`
  - `sameMachine(a, b): boolean`
  - `hasRemoteMachines(list): boolean`
  - `selectableMachines(list): { name: string | null, label: string, layout: string, ready: boolean }[]`
  - Updated `newRoomPlan(form, spaceList)` (duplicate check scoped by `sameMachine`, passes `machine` to `space.new`)
  - Updated `launchPlan(form, spaceList)` (passes `machine` for `NEW_SPACE` and `FREE_SPACE`, scopes `FREE_NAME` lookup by `sameMachine`)
  - Updated `tabIdFor`, `spaceForIsland`, `roomsToRelease`, `roomRenames`, `moveByLabelPlan`, `moveToFreePlan`, `teamSpaceState`, `teamFixPlan`, `freeSweepPlan` (scoped by `sameMachine`)

- [ ] **Step 1: Write failing tests in `tests/multi-machine.test.mjs`**
  Cover `machineOf`, `sameMachine`, `hasRemoteMachines`, `selectableMachines`, `newRoomPlan` (same name on different machines allowed; same name on same machine rejected; `machine` passed to `space.new`), `launchPlan` (`NEW_SPACE` & `FREE_SPACE` with `machine`), `tabIdFor`, `spaceForIsland`, `moveByLabelPlan` (rejects cross-machine), `teamSpaceState`, `freeSweepPlan`, `roomsToRelease`.

- [ ] **Step 2: Run tests to verify failure**
  Run `node --test tests/multi-machine.test.mjs`

- [ ] **Step 3: Implement helpers and machine-scoped matching in `hakoniwa/mods/hakoniwa/actions.js`**
  Add `machineOf`, `sameMachine`, `hasRemoteMachines`, `selectableMachines`, and update `newRoomPlan`, `launchPlan`, `tabIdFor`, `spaceForIsland`, `roomsToRelease`, `roomRenames`, `moveToSpacePlan`, `moveToFreePlan`, `moveByLabelPlan`, `teamSpaceState`, `teamFixPlan`, `freeSweepPlan`.

- [ ] **Step 4: Run tests to verify pass**
  Run `node --test tests/multi-machine.test.mjs`

---

### Task 2: Collector & Island Grouping (`hakoniwa-collector.py`)

**Files:**
- Modify: `hakoniwa/mods/hakoniwa/py/hakoniwa-collector.py`
- Test: `tests/test_collector.py`

**Interfaces:**
- Consumes: `term['address']` (`machine/id` or `id`), optional `term['machine']`
- Produces: `agent['machine']` (`str | None`), machine-scoped `island_of(agent)` keys (`app:<machine>:<title>`, `free:<machine>:Free desk`), and `island['machine']` in `assemble()`.

- [ ] **Step 1: Write failing tests in `tests/test_collector.py`**
  Test `core_agent` extracting `machine` from `machine/t1` and `term.get('machine')`, and `island_of` producing distinct keys for `my-app` on `Local` vs `server-1` and `Free` on `Local` vs `server-1`.

- [ ] **Step 2: Run Python tests to verify failure**
  Run `python3 -m unittest tests/test_collector.py`

- [ ] **Step 3: Implement `machine` extraction and `island_of` scoping in `hakoniwa/mods/hakoniwa/py/hakoniwa-collector.py`**
  Update `core_agent`, `island_of`, and `assemble` (preserve `machine` on each island dict).

- [ ] **Step 4: Run Python tests to verify pass**
  Run `python3 -m unittest tests/test_collector.py`

---

### Task 3: "New space (project)" Machine Selector (`room.js` & `actions.js`)

**Files:**
- Modify: `hakoniwa/mods/hakoniwa/room.js:170-231`
- Modify: `hakoniwa/mods/hakoniwa/actions.js:313-340` (`recentFolders`, `newRoomHeight`)
- Test: `tests/multi-machine.test.mjs`

**Interfaces:**
- Consumes: `machines()`, `spaces()`, `hasRemoteMachines`, `selectableMachines`, `sameMachine`, `newRoomPlan`, `newRoom`
- Produces: Machine chip selector in `roomNewView` when `hasRemoteMachines(machines)` is true; `newRoomHeight(recent, hasMachines)`; machine-filtered `recentFolders`.

- [ ] **Step 1: Write failing tests for `newRoomHeight(recent, true/false)`**
  Add test in `tests/multi-machine.test.mjs`.

- [ ] **Step 2: Update `newRoomHeight` in `actions.js` and `openNewRoom`/`initRoomNew`/`roomNewView` in `room.js`**
  - Import `machines` from `"herdr"`, and `hasRemoteMachines`, `selectableMachines`, `sameMachine` from `"./actions.js"`.
  - Store `machines` and default `machine` (active space's `machine` if `ready`, else `null`) in `openNewRoom` / `initRoomNew`.
  - Render Machine chips in `roomNewView` when `hasRemoteMachines` is true (`ready` clickable, `loading`/`unavailable` disabled with status).
  - Disable `Choose…` (`pickFolder`) when `f.machine != null` with *"Local only"* note.
  - Filter `recentFolders` by selected machine (local uses `view.json` + local spaces; remote uses only spaces on that machine).
  - Pass `machine: f.machine` into `form` in `submit`.

- [ ] **Step 3: Run tests**
  Run `node --test tests/multi-machine.test.mjs`

---

### Task 4: "New agent / New terminal" Machine Selector (`launch.js`)

**Files:**
- Modify: `hakoniwa/mods/hakoniwa/launch.js:1-265`
- Test: `tests/multi-machine.test.mjs`

**Interfaces:**
- Consumes: `machines()`, `spaces()`, `hasRemoteMachines`, `selectableMachines`, `sameMachine`, `launchPlan`
- Produces: Machine chip selector in `launchView` for `NEW_SPACE` / `FREE_SPACE`, machine labels in `Project (room)` dropdown, disabled `Browse` on remote machines, `launchHeight` adjustment.

- [ ] **Step 1: Write failing tests for `launchHeight` with `hasMachines`**
  Add test in `tests/multi-machine.test.mjs`.

- [ ] **Step 2: Update `launch.js`**
  - Import `machines` from `"herdr"` and `hasRemoteMachines`, `selectableMachines`, `sameMachine` from `"./actions.js"`.
  - In `openLaunch`: include `machine` on `spaces` items (`{ id: s.id, name: s.name, machine: s.machine ?? null }`), read `machines()`, compute default `machine`, pass `machines` and `machine` in `props`.
  - In `initLaunch`: initialize `f.machine`.
  - In `launchDerived`: compute effective `targetMachine` (existing space's `machine` if existing space, else `f.machine`).
  - In `launchView`:
    - Show `s.machine ? `${s.name} · ${s.machine}` : s.name` in `projectItems`.
    - When `hasRemoteMachines` is true and `!child`:
      - If existing space is selected, show read-only machine note (`Machine: ${targetMachine || "Local"}`).
      - If `NEW_SPACE` or `FREE_SPACE`, show Machine chips (`ready` clickable, `loading`/`unavailable` disabled with status).
    - Disable `Browse` (`pickFolder`) when `targetMachine != null` with tooltip *"Folder picker is local only"*.
    - Pass `machine: targetMachine` in `form` on `submit`.

- [ ] **Step 3: Run tests**
  Run `node --test tests/multi-machine.test.mjs`

---

### Task 5: Machine Badges & Scoped Panel/Office/Detail (`panel.js`, `office.js`, `detail.js`)

**Files:**
- Modify: `hakoniwa/mods/hakoniwa/panel.js:95-175, 385-470`
- Modify: `hakoniwa/mods/hakoniwa/office.js:1692-1705`
- Modify: `hakoniwa/mods/hakoniwa/detail.js:80-86`
- Test: `tests/multi-machine.test.mjs`

**Interfaces:**
- Consumes: `sameMachine`, `machineOf`, `spaceForIsland`
- Produces: Machine-scoped `panelRows` & `dropTargets` & `dragPlanFor`, machine badge on remote space rows in `panel.js`, machine badge on remote room plates in `office.js`, machine info in `detail.js`.

- [ ] **Step 1: Write failing tests for `panelRows`, `dropTargets`, and `dragPlanFor` across machines**
  Add tests in `tests/multi-machine.test.mjs` verifying `panelRows` separates same-named spaces on different machines and `dropTargets` excludes spaces on other machines.

- [ ] **Step 2: Update `panel.js`, `office.js`, and `detail.js`**
  - `panel.js`: import `sameMachine`, `machineOf`; scope `whereOf(t)[0] === sp.name && sameMachine(t, sp)` in `panelRows`; include `machine: sp.machine ?? null` on `space` rows; render a compact machine badge on remote space headers; filter `dropTargets` by `sameMachine(agent, s)`; scope `dragPlanFor` free-space lookup by `sameMachine`.
  - `office.js`: on `plate-${isl.key}`, resolve `machine = isl.machine ?? spaceForIsland(mineAgents, spaceList, isl)?.machine ?? null` and include `[${machine}]` (or compact badge) in plate text when non-null.
  - `detail.js`: include `a.machine` in `detailHead`'s `info` tooltip string.

- [ ] **Step 3: Run full test suite**
  Run `tests/run.sh` (or `node --test tests/*.test.mjs` and `python3 -m unittest tests/test_collector.py`).
