import assert from "node:assert/strict";
import test from "node:test";
import { createRoutePlanner } from "../lib/routing/route.ts";
import { buildNavigationGraph } from "../lib/routing/graph.ts";
import { estimateTraversalSeconds } from "../lib/routing/timing.ts";
import { generateDirections } from "../lib/routing/directions.ts";

// Synthetic geometry only. These fixtures are not faculty floor plans or routes.
const floors = [
  { id: "a0", block: "Blok A", level: 0, name: "Aras Bawah" },
  { id: "a2", block: "Blok A", level: 2, name: "Aras Dua" },
  { id: "b0", block: "Blok B", level: 0, name: "Aras Bawah" },
  { id: "b3", block: "Blok B", level: 3, name: "Aras Tiga" },
];

function node(id, x = 0, y = 0, overrides = {}) {
  return { id, floorId: "a0", kind: "corridor", x, y, ...overrides };
}

function edge(from, to, distanceMeters, overrides = {}) {
  return {
    id: `${from}:${to}`,
    fromNodeId: from,
    toNodeId: to,
    distanceMeters,
    ...overrides,
  };
}

function data(nodes, edges) {
  return { floors, nodes, edges };
}

function getRoute(planner, start, destination) {
  const result = planner.findRoute(start, destination);
  assert.equal(result.ok, true, JSON.stringify(result));
  return result.route;
}

function assertClose(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);
}

test("finds the shortest weighted path in start-to-destination order", () => {
  const planner = createRoutePlanner(
    data(
      [node("start"), node("detour", 9000), node("end", 1)],
      [
        edge("start", "end", 100),
        edge("start", "detour", 10),
        edge("detour", "end", 10),
      ],
    ),
  );
  const route = getRoute(planner, "start", "end");
  assert.deepEqual(route.nodeIds, ["start", "detour", "end"]);
  assert.equal(route.totalDistanceMeters, 20);
  assertClose(route.estimatedWalkingSeconds, 20 / 1.3);
  assert.deepEqual(
    route.legs.map((leg) => leg.edgeId),
    ["start:detour", "detour:end"],
  );
});

test("preserves one-way edges and supports asymmetric reverse distances", () => {
  const planner = createRoutePlanner(
    data(
      [node("a"), node("b", 10)],
      [edge("a", "b", 10, { bidirectional: false })],
    ),
  );
  assert.equal(getRoute(planner, "a", "b").totalDistanceMeters, 10);
  assert.equal(planner.findRoute("b", "a").error.code, "no_route");

  const asymmetric = createRoutePlanner(
    data(
      [node("a"), node("b", 10)],
      [
        edge("a", "b", 10, { bidirectional: false }),
        edge("b", "a", 25, { bidirectional: false }),
      ],
    ),
  );
  assert.equal(getRoute(asymmetric, "b", "a").totalDistanceMeters, 25);
});

test("reuses a graph for repeated queries without leaking search state", () => {
  const planner = createRoutePlanner(
    data(
      [node("a"), node("b", 10), node("isolated", 20)],
      [edge("a", "b", 10)],
    ),
  );
  assert.deepEqual(getRoute(planner, "a", "b").nodeIds, ["a", "b"]);
  assert.equal(planner.findRoute("a", "isolated").error.code, "no_route");
  assert.deepEqual(getRoute(planner, "b", "a").nodeIds, ["b", "a"]);
});

test("returns useful results for unknown, disconnected, and identical endpoints", () => {
  const planner = createRoutePlanner(
    data([node("a", 0, 0, { landmarkLabel: "Test entrance" }), node("b")], []),
  );
  assert.equal(planner.findRoute("missing", "a").error.code, "unknown_start");
  assert.equal(
    planner.findRoute("a", "missing").error.code,
    "unknown_destination",
  );
  assert.equal(planner.findRoute("a", "b").error.code, "no_route");
  const route = getRoute(planner, "a", "a");
  assert.deepEqual(route.nodeIds, ["a"]);
  assert.deepEqual(route.legs, []);
  assert.equal(route.totalDistanceMeters, 0);
  assert.equal(route.estimatedWalkingSeconds, 0);
  assert.equal(route.segments[0].points.length, 1);
  assert.equal(
    route.directions[0].instruction,
    "You are already at Test entrance.",
  );
  assert.equal(createRoutePlanner(data([], [])).findRoute("a", "a").ok, false);
});

test("handles zero-distance edges and zero-distance cycles", () => {
  const route = getRoute(
    createRoutePlanner(
      data(
        [node("a"), node("b"), node("c", 5)],
        [edge("a", "b", 0), edge("b", "c", 5)],
      ),
    ),
    "a",
    "c",
  );
  assert.deepEqual(route.nodeIds, ["a", "b", "c"]);
  assert.equal(route.totalDistanceMeters, 5);
  assert.ok(
    route.directions.every((step) => !step.instruction.includes("NaN")),
  );
});

function multiFloorData() {
  return data(
    [
      node("entrance", 0, 10, { kind: "entrance" }),
      node("stairs0", 10, 10, { kind: "stairs", landmarkLabel: "Test stairs" }),
      node("stairs2", 10, 70, { kind: "stairs", floorId: "a2" }),
      node("junction", 20, 70, { floorId: "a2" }),
      node("bridgeA", 40, 70, { floorId: "a2", kind: "block_connector" }),
      node("bridgeB", 300, 100, { floorId: "b3", kind: "block_connector" }),
      node("lift3", 320, 100, { floorId: "b3", kind: "lift" }),
      node("lift0", 0, 20, { floorId: "b0", kind: "lift" }),
      node("room", 20, 20, {
        floorId: "b0",
        kind: "room_door",
        landmarkLabel: "Test room",
      }),
    ],
    [
      edge("entrance", "stairs0", 10),
      edge("stairs0", "stairs2", 8),
      edge("stairs2", "junction", 10),
      edge("junction", "bridgeA", 20),
      edge("bridgeA", "bridgeB", 15),
      edge("bridgeB", "lift3", 20),
      edge("lift3", "lift0", 12),
      edge("lift0", "room", 20),
    ],
  );
}

test("routes through stairs, the unequal-level bridge, and a lift", () => {
  const route = getRoute(
    createRoutePlanner(multiFloorData()),
    "entrance",
    "room",
  );
  assert.equal(route.totalDistanceMeters, 115);
  assertClose(route.estimatedWalkingSeconds, 115 / 1.3 + 20 + 30);
  assert.deepEqual(
    route.segments.map((segment) => segment.floorId),
    ["a0", "a2", "b3", "b0"],
  );
  assert.equal(
    route.legs.find((leg) => leg.edgeId === "bridgeA:bridgeB").kind,
    "bridge",
  );
  assert.match(
    route.directions.find((step) => step.kind === "stairs").instruction,
    /up to Aras Dua/,
  );
  assert.match(
    route.directions.find((step) => step.kind === "bridge").instruction,
    /Blok B, Aras Tiga/,
  );
  assert.match(
    route.directions.find((step) => step.kind === "lift").instruction,
    /Aras Bawah/,
  );
  assert.equal(route.directions.at(-1).instruction, "Arrive at Test room.");
  assert.equal(
    route.directions.find((step) => step.fromNodeId === "bridgeB").kind,
    "walk",
  );
  assertClose(
    route.directions.reduce((sum, step) => sum + step.distanceMeters, 0),
    115,
  );
  assertClose(
    route.directions.reduce((sum, step) => sum + step.estimatedSeconds, 0),
    route.estimatedWalkingSeconds,
  );
  assert.deepEqual(JSON.parse(JSON.stringify(route)), route);
});

test("reverses bridge and stair instructions without assuming consecutive levels", () => {
  const route = getRoute(
    createRoutePlanner(multiFloorData()),
    "room",
    "entrance",
  );
  assert.match(
    route.directions.find((step) => step.kind === "bridge").instruction,
    /Blok A, Aras Dua/,
  );
  assert.match(
    route.directions.find((step) => step.kind === "stairs").instruction,
    /down to Aras Bawah/,
  );
});

test("transition penalties affect route choice but never inflate physical distance", () => {
  const input = data(
    [
      node("start", 0, 0, { kind: "stairs" }),
      node("upper1", 0, 0, { floorId: "a2", kind: "stairs" }),
      node("upper2", 10, 0, { floorId: "a2", kind: "stairs" }),
      node("end", 10, 0, { kind: "stairs" }),
    ],
    [
      edge("start", "end", 40),
      edge("start", "upper1", 8),
      edge("upper1", "upper2", 8),
      edge("upper2", "end", 8),
    ],
  );
  const defaultRoute = getRoute(createRoutePlanner(input), "start", "end");
  assert.deepEqual(defaultRoute.nodeIds, ["start", "end"]);
  assert.equal(defaultRoute.totalDistanceMeters, 40);
  const withoutPenalty = getRoute(
    createRoutePlanner(input, { stairsPenaltySeconds: 0 }),
    "start",
    "end",
  );
  assert.equal(withoutPenalty.totalDistanceMeters, 24);
  assert.deepEqual(
    withoutPenalty.segments.map((segment) => segment.floorId),
    ["a0", "a2", "a0"],
  );
  assert.deepEqual(
    withoutPenalty.segments[0].points.map((point) => point.nodeId),
    ["start"],
  );
  assert.deepEqual(
    withoutPenalty.segments[2].points.map((point) => point.nodeId),
    ["end"],
  );
});

for (const [description, end, expected] of [
  ["right", [10, 10], "turn_right"],
  ["left", [10, -10], "turn_left"],
  ["around", [0, 0], "turn_around"],
]) {
  test(`generates a ${description} turn using SVG coordinates`, () => {
    const route = getRoute(
      createRoutePlanner(
        data(
          [node("a"), node("b", 10), node("c", ...end)],
          [edge("a", "b", 10), edge("b", "c", 10)],
        ),
      ),
      "a",
      "c",
    );
    assert.deepEqual(
      route.directions.map((step) => step.kind),
      ["walk", expected, "arrive"],
    );
  });
}

test("merges straight walks but keeps intermediate landmarks visible", () => {
  const nodes = [
    node("a"),
    node("b", 10),
    node("c", 20, 0, { landmarkLabel: "Test lab" }),
  ];
  const edges = [edge("a", "b", 10), edge("b", "c", 10)];
  const straight = getRoute(createRoutePlanner(data(nodes, edges)), "a", "c");
  assert.equal(straight.directions.length, 2);
  assert.equal(
    straight.directions[0].instruction,
    "Walk 20 m toward Test lab.",
  );
  const landmark = getRoute(
    createRoutePlanner(
      data(
        nodes.map((point) =>
          point.id === "b" ? { ...point, landmarkLabel: "Test lift" } : point,
        ),
        edges,
      ),
    ),
    "a",
    "c",
  );
  assert.equal(landmark.directions.length, 3);
  assert.match(landmark.directions[0].instruction, /Test lift/);
  assert.match(landmark.directions[1].instruction, /Test lab/);
});

test("does not invent a turn at coincident SVG points or display zero for a short walk", () => {
  const route = getRoute(
    createRoutePlanner(
      data(
        [node("a"), node("b"), node("c", 0, 1)],
        [edge("a", "b", 0), edge("b", "c", 0.2)],
      ),
    ),
    "a",
    "c",
  );
  assert.deepEqual(
    route.directions.map((step) => step.kind),
    ["walk", "arrive"],
  );
  assert.match(route.directions[0].instruction, /less than 1 m/);
});

test("walking time uses measured distance plus a penalty per transition edge", () => {
  assertClose(estimateTraversalSeconds(130, "walk"), 100);
  assertClose(estimateTraversalSeconds(13, "stairs"), 30);
  assertClose(estimateTraversalSeconds(13, "lift"), 40);
  assertClose(estimateTraversalSeconds(13, "bridge"), 10);
  assertClose(
    estimateTraversalSeconds(13, "lift", {
      walkingSpeedMetersPerSecond: 1,
      stairsPenaltySeconds: 5,
      liftPenaltySeconds: 7,
    }),
    20,
  );
  assert.throws(() => estimateTraversalSeconds(-1, "walk"));
  assert.throws(() => estimateTraversalSeconds(Infinity, "walk"));
  assert.throws(() => estimateTraversalSeconds(NaN, "walk"));
});

for (const options of [
  { walkingSpeedMetersPerSecond: 0 },
  { walkingSpeedMetersPerSecond: -1 },
  { walkingSpeedMetersPerSecond: Infinity },
  { walkingSpeedMetersPerSecond: NaN },
  { stairsPenaltySeconds: -1 },
  { liftPenaltySeconds: -1 },
]) {
  test(`rejects invalid routing configuration: ${JSON.stringify(options)}`, () => {
    assert.throws(() => createRoutePlanner(data([], []), options));
  });
}

test("validates graph identifiers, geometry, distances, references, and connection types", () => {
  const base = data([node("a"), node("b", 10)], [edge("a", "b", 10)]);
  const malformed = [
    { ...base, nodes: [node("a"), node("a")] },
    { ...base, floors: [floors[0], floors[0]] },
    {
      ...base,
      floors: [floors[0], { ...floors[0], id: "duplicate-location" }],
    },
    { ...base, nodes: [node(" ")] },
    { ...base, nodes: [node("a", NaN)] },
    { ...base, nodes: [node("a", 0, Infinity)] },
    { ...base, nodes: [node("a", 0, 0, { floorId: "missing" })] },
    { ...base, nodes: [node("a", 0, 0, { kind: "teleport" })] },
    { ...base, edges: [edge("a", "missing", 10)] },
    { ...base, edges: [edge("a", "b", -1)] },
    { ...base, edges: [edge("a", "b", Infinity)] },
    { ...base, edges: [edge("a", "a", 0)] },
    { ...base, edges: [edge("a", "b", 10), edge("a", "b", 20)] },
    { ...base, edges: [edge("a", "b", 10), edge("b", "a", 20)] },
    { ...base, nodes: [node("a"), node("b", 0, 0, { floorId: "a2" })] },
    {
      ...base,
      nodes: [
        node("a", 0, 0, { kind: "stairs" }),
        node("b", 0, 0, { floorId: "a2", kind: "lift" }),
      ],
    },
    {
      ...base,
      nodes: [
        node("a", 0, 0, { kind: "stairs" }),
        node("b", 0, 0, { floorId: "b3", kind: "stairs" }),
      ],
    },
  ];
  for (const input of malformed)
    assert.throws(() => buildNavigationGraph(input));
});

test("rejects overflowing route costs and incomplete direction input", () => {
  const input = data(
    [node("a"), node("b")],
    [edge("a", "b", Number.MAX_VALUE)],
  );
  assert.throws(
    () =>
      createRoutePlanner(input, {
        walkingSpeedMetersPerSecond: Number.MIN_VALUE,
      }),
    /numeric range/,
  );
  assert.throws(() => generateDirections([], []), /ordered route/);
});

test("a planner retains its snapshot when the caller changes input data", () => {
  const input = data([node("a"), node("b", 10)], [edge("a", "b", 10)]);
  const planner = createRoutePlanner(input);
  input.edges[0].distanceMeters = 999;
  input.nodes[1].x = 999;
  assert.equal(getRoute(planner, "a", "b").totalDistanceMeters, 10);
  assert.equal(getRoute(planner, "a", "b").segments[0].points[1].x, 10);
});

test("weighted paths match an independent all-pairs shortest-path calculation", () => {
  const nodes = Array.from({ length: 8 }, (_, index) =>
    node(`n${index}`, index * 1000),
  );
  const edges = [];
  const expected = nodes.map((_, row) =>
    nodes.map((_, column) => (row === column ? 0 : Infinity)),
  );
  for (let from = 0; from < nodes.length; from += 1) {
    for (let to = 0; to < nodes.length; to += 1) {
      if (from === to || (from * 7 + to * 3) % 4 === 0) continue;
      const weight = (from * 11 + to * 7) % 19;
      edges.push(edge(`n${from}`, `n${to}`, weight, { bidirectional: false }));
      expected[from][to] = weight;
    }
  }
  for (let via = 0; via < nodes.length; via += 1) {
    for (let from = 0; from < nodes.length; from += 1) {
      for (let to = 0; to < nodes.length; to += 1) {
        expected[from][to] = Math.min(
          expected[from][to],
          expected[from][via] + expected[via][to],
        );
      }
    }
  }
  const planner = createRoutePlanner(data(nodes, edges));
  for (let from = 0; from < nodes.length; from += 1) {
    for (let to = 0; to < nodes.length; to += 1) {
      const result = planner.findRoute(`n${from}`, `n${to}`);
      if (expected[from][to] === Infinity)
        assert.equal(result.error.code, "no_route");
      else {
        assert.equal(result.ok, true);
        assert.equal(result.route.totalDistanceMeters, expected[from][to]);
      }
    }
  }
});
