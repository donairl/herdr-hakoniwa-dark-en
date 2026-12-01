import assert from "node:assert/strict";
const A = await import(new URL("../hakoniwa/mods/hakoniwa", import.meta.url).pathname + "/actions.js");

// 1. machineOf / sameMachine / hasRemoteMachines / selectableMachines
assert.equal(A.machineOf(null), null);
assert.equal(A.machineOf({ machine: null, id: "sp-1" }), null);
assert.equal(A.machineOf({ machine: "server-1", id: "server-1/sp-1" }), "server-1");
assert.equal(A.machineOf({ address: "server-2/t4" }), "server-2");
assert.equal(A.machineOf({ address: "t4" }), null);
assert.equal(A.machineOf({ id: "app:server-3/t9" }), "server-3");
assert.equal(A.machineOf({ id: "app:t9" }), null);

assert.equal(A.sameMachine({ machine: null }, { address: "t1" }), true);
assert.equal(A.sameMachine({ machine: "server-1" }, { address: "server-1/t1" }), true);
assert.equal(A.sameMachine({ machine: "server-1" }, { address: "t1" }), false);
assert.equal(A.sameMachine({ machine: "server-1" }, { machine: "server-2" }), false);

assert.equal(A.hasRemoteMachines([]), false);
assert.equal(A.hasRemoteMachines([{ name: null, layout: "ready" }]), false);
assert.equal(A.hasRemoteMachines([{ name: null, layout: "ready" }, { name: "gpu-1", layout: "ready" }]), true);

assert.deepEqual(
  A.selectableMachines([
    { name: null, layout: "loading" },
    { name: "gpu-1", layout: "ready" },
    { name: "gpu-2", layout: "unavailable" },
    { name: "gpu-3", layout: "loading" },
  ]),
  [
    { name: null, label: "Local", layout: "loading", ready: true },
    { name: "gpu-1", label: "gpu-1", layout: "ready", ready: true },
    { name: "gpu-2", label: "gpu-2", layout: "unavailable", ready: false },
    { name: "gpu-3", label: "gpu-3", layout: "loading", ready: false },
  ]
);

// 2. newRoomPlan: duplicate check scoped per machine + machine passed to space.new
const spaces = [
  { id: "sp-1", name: "my-app", machine: null, tabs: [{ id: "tab-1", name: "1" }] },
  { id: "gpu-1/sp-1", name: "my-app", machine: "gpu-1", tabs: [{ id: "gpu-1/tab-1", name: "1" }] },
  { id: "sp-free", name: "Free", machine: null, tabs: [{ id: "tab-f", name: "1" }] },
];
assert.equal(A.newRoomPlan({ name: "my-app", machine: null }, spaces).ok, false);
assert.equal(A.newRoomPlan({ name: "my-app", machine: "gpu-1" }, spaces).ok, false);
const rRemote = A.newRoomPlan({ name: "my-app", folder: "/srv/my-app", machine: "gpu-2" }, spaces);
assert.equal(rRemote.ok, true);
assert.deepEqual(rRemote.calls, [{ cmd: "space.new", args: { name: "my-app", folder: "/srv/my-app", machine: "gpu-2" } }]);
const rLocal = A.newRoomPlan({ name: "other", machine: null }, spaces);
assert.deepEqual(rLocal.calls, [{ cmd: "space.new", args: { name: "other" } }]);

// 3. launchPlan: NEW_SPACE & FREE_SPACE with machine
const lNew = A.launchPlan({ space: A.NEW_SPACE, kind: "claude", machine: "gpu-1" }, spaces);
assert.equal(lNew.ok, true);
assert.equal(lNew.calls[0].cmd, "space.new");
assert.equal(lNew.calls[0].args.machine, "gpu-1");

const lFreeRemote = A.launchPlan({ space: A.FREE_SPACE, kind: "claude", machine: "gpu-1" }, spaces);
assert.equal(lFreeRemote.ok, true);
assert.equal(lFreeRemote.calls[0].cmd, "space.new"); // Free exists on local, NOT on gpu-1!
assert.equal(lFreeRemote.calls[0].args.name, A.FREE_NAME);
assert.equal(lFreeRemote.calls[0].args.machine, "gpu-1");

const lFreeLocal = A.launchPlan({ space: A.FREE_SPACE, kind: "claude", machine: null }, spaces);
assert.equal(lFreeLocal.ok, true);
assert.equal(lFreeLocal.calls[0].cmd, "tab.new");
assert.equal(lFreeLocal.calls[0].args.space, "sp-free");

// Switching a remote Free space ID to Local must still launch on Local
const spacesWithRemoteFree = [...spaces, { id: "gpu-1/sp-free", name: "Free", machine: "gpu-1", tabs: [{ id: "gpu-1/tab-f", name: "1" }] }];
const lFreeSwitchLocal = A.launchPlan({ space: "gpu-1/sp-free", kind: "claude", machine: null }, spacesWithRemoteFree);
assert.equal(lFreeSwitchLocal.ok, true);
assert.equal(lFreeSwitchLocal.calls[0].cmd, "tab.new");
assert.equal(lFreeSwitchLocal.calls[0].args.space, "sp-free");

// defaultSpace must respect sameMachine when spaces share a name
assert.equal(A.defaultSpace(spaces, { space: "my-app", machine: "gpu-1" }), "gpu-1/sp-1");
assert.equal(A.defaultSpace(spaces, { space: "my-app", machine: null }), "sp-1");

// 4. tabIdFor / spaceForIsland / moveByLabelPlan / teamSpaceState / freeSweepPlan / roomsToRelease
assert.equal(A.tabIdFor({ space: "my-app", tab: "1", machine: "gpu-1", address: "gpu-1/t1" }, spaces), "gpu-1/tab-1");
assert.equal(A.tabIdFor({ space: "my-app", tab: "1", machine: null, address: "t1" }, spaces), "tab-1");

assert.equal(
  A.spaceForIsland([{ source: "app", space: "my-app", machine: "gpu-1", address: "gpu-1/t1" }], spaces)?.id,
  "gpu-1/sp-1"
);
assert.equal(
  A.spaceForIsland([], spaces, { source: "app", title: "my-app", machine: "gpu-1" })?.id,
  "gpu-1/sp-1"
);

// Cross-machine moveByLabelPlan must be rejected
assert.equal(
  A.moveByLabelPlan({ source: "app", address: "gpu-1/t1", space: "other", machine: "gpu-1" }, "sp-1", spaces).ok,
  false
);
assert.equal(
  A.moveByLabelPlan({ source: "app", address: "gpu-1/t1", space: "other", machine: "gpu-1" }, "gpu-1/sp-1", spaces).ok,
  true
);

// freeSweepPlan: remote agent without space must NOT be swept into local Free space
const sweepRemote = A.freeSweepPlan(
  [{ id: "app:gpu-1/t5", source: "app", address: "gpu-1/t5", machine: "gpu-1", space: "", live: true }],
  spaces
);
assert.equal(sweepRemote.state, "make");
assert.equal(sweepRemote.calls[0].cmd, "space.new");
assert.equal(sweepRemote.calls[0].args.machine, "gpu-1");

// roomsToRelease: local agent in my-app must NOT keep gpu-1/my-app alive
const seen = new Map();
const agentsLocalOnly = [{ source: "app", space: "my-app", machine: null, address: "t1" }];
A.roomsToRelease(seen, spaces, agentsLocalOnly, [], 1000);
assert.equal(seen.get("sp-1")?.had, true);
assert.equal(seen.get("gpu-1/sp-1")?.had, false);

// 5. newRoomHeight & recentFolders with machine
assert.ok(A.newRoomHeight([], true) > A.newRoomHeight([], false));
const spWithFolders = [
  { id: "sp-1", name: "a", machine: null, folder: "/home/u/a" },
  { id: "gpu-1/sp-1", name: "b", machine: "gpu-1", folder: "/srv/b" },
];
assert.deepEqual(A.recentFolders({ recent: [{ folder: "/home/u/old" }] }, spWithFolders, 8, null), ["/home/u/a", "/home/u/old"]);
assert.deepEqual(A.recentFolders({ recent: [{ folder: "/home/u/old" }] }, spWithFolders, 8, "gpu-1"), ["/srv/b"]);

console.log("multi-machine actions ok");
