import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import {
  computeRoute,
  createRoutePlanner,
  rankFacultyEntrances,
  buildNavigationGraph,
} from "../lib/routing/engine.ts";
const floor = {
  id: "f",
  block: "Synthetic",
  level: 0,
  name: "Test floor",
  svg_path: "/test.svg",
  svg_width: 100,
  svg_height: 100,
};
function node(id, x = 0, y = 0, extra = {}) {
  return {
    id,
    floor_id: "f",
    x,
    y,
    node_type: "corridor",
    landmark_label: null,
    ...extra,
  };
}
function edge(from, to, distance, extra = {}) {
  return {
    id: from + ":" + to,
    from_node_id: from,
    to_node_id: to,
    distance,
    is_bidirectional: true,
    ...extra,
  };
}
function data(nodes, edges) {
  return { floors: [floor], nodes, edges };
}
function getRoute(planner, start, end) {
  const result = planner.findRoute(start, end);
  assert.equal(result.ok, true, JSON.stringify(result));
  return result.route;
}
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
      edges.push(
        edge(`n${from}`, `n${to}`, weight, { is_bidirectional: false }),
      );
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

test("preserves exact baseline directions, route interface, and entrance ranking", () => {
  const f = JSON.parse(
    fs.readFileSync("tests/fixtures/fsktm-graph.json", "utf8"),
  );
  const graph = {
    ...f,
    rooms: f.roomBindings.map((r) => ({
      code: r.code,
      name: r.code,
      name_ms: r.code,
      graph_node_id: r.graph_node_id,
    })),
  };
  const baseline = JSON.parse(
    fs.readFileSync("tests/fixtures/routing-baseline.json", "utf8"),
  );
  for (const c of baseline.cases)
    assert.deepEqual(
      computeRoute(graph, c.start, c.destination, {
        accessibleOnly: c.accessibleOnly,
      }),
      c.result,
    );
  assert.deepEqual(
    rankFacultyEntrances(graph, baseline.cases[0].destination),
    baseline.ranking,
  );
});

test("one-way asymmetric links, repeated queries, isolated endpoints and zero cycles", () => {
  const planner = createRoutePlanner(
    data(
      [node("a"), node("b", 1000), node("c")],
      [
        edge("a", "b", 0, { is_bidirectional: false }),
        edge("b", "a", 7, { is_bidirectional: false }),
      ],
    ),
  );
  assert.equal(getRoute(planner, "a", "b").totalDistanceMeters, 0);
  assert.equal(getRoute(planner, "b", "a").totalDistanceMeters, 7);
  assert.equal(planner.findRoute("a", "c").reason, "no_path");
  assert.equal(planner.findRoute("missing", "a").reason, "missing_start");
  assert.equal(planner.findRoute("a", "missing").reason, "missing_destination");
  assert.equal(getRoute(planner, "a", "a").estimatedSeconds, 0);
  const oneway = createRoutePlanner(
    data(
      [node("a"), node("b")],
      [edge("a", "b", 2, { is_bidirectional: false })],
    ),
  );
  assert.equal(oneway.findRoute("b", "a").ok, false);
});

for (const value of [-1, NaN, Infinity])
  test("rejects invalid distance " + String(value), () => {
    assert.throws(() =>
      createRoutePlanner(data([node("a"), node("b")], [edge("a", "b", value)])),
    );
  });
for (const configuration of [
  { walkingSpeedMps: 0 },
  { walkingSpeedMps: NaN },
  { stairsPenaltySeconds: -1 },
  { liftPenaltySeconds: Infinity },
  { bridgePenaltySeconds: -1 },
])
  test(
    "rejects invalid configuration " + String(Object.values(configuration)[0]),
    () => {
      assert.throws(() => createRoutePlanner(data([], []), { configuration }));
    },
  );

test("rejects duplicate nodes, unknown floors, missing references and self loops", () => {
  assert.throws(() => createRoutePlanner(data([node("a"), node("a")], [])));
  assert.throws(() => createRoutePlanner(data([node("a", NaN)], [])));
  assert.throws(() =>
    createRoutePlanner(data([node("a", 0, 0, { floor_id: "missing" })], [])),
  );
  assert.throws(() =>
    createRoutePlanner(data([node("a")], [edge("a", "b", 2)])),
  );
  assert.throws(() =>
    createRoutePlanner(data([node("a")], [edge("a", "a", 0)])),
  );
  assert.throws(() => buildNavigationGraph([node("a"), node("a")], []));
});

test("production excludes isolated bad edges and refuses ambiguous graphs", () => {
  const original = console.error;
  const reports = [];
  console.error = (...args) => reports.push(args);
  try {
    const graph = data(
      [node("a"), node("b")],
      [edge("a", "b", 5), edge("a", "missing", 2)],
    );
    assert.equal(
      getRoute(
        createRoutePlanner(graph, { validationMode: "tolerant" }),
        "a",
        "b",
      ).totalDistanceMeters,
      5,
    );
    assert.equal(
      createRoutePlanner(data([node("a"), node("a")], []), {
        validationMode: "tolerant",
      }).findRoute("a", "a").ok,
      false,
    );
    assert.ok(reports.length >= 2);
  } finally {
    console.error = original;
  }
});

test("custom configuration changes time consistently while preserving accessibility", () => {
  const f = JSON.parse(
    fs.readFileSync("tests/fixtures/fsktm-graph.json", "utf8"),
  );
  const start = f.checkpoints.find((c) => c.code === "QR_BLOK_B_KK8").node_id;
  const destination = f.roomBindings.find(
    (r) => r.code === "MM1",
  ).graph_node_id;
  const options = {
    accessibleOnly: true,
    configuration: {
      walkingSpeedMps: 1,
      stairsPenaltySeconds: 0,
      liftPenaltySeconds: 0,
      bridgePenaltySeconds: 0,
    },
  };
  const result = computeRoute(f, start, destination, options);
  assert.equal(result.ok, true);
  assert.equal(result.route.usesStairs, false);
  assert.equal(result.route.usesLift, true);
  assert.equal(result.route.estimatedSeconds, result.route.totalDistanceMeters);
  const bk1 = f.roomBindings.find((r) => r.code === "BK1").graph_node_id;
  assert.equal(computeRoute(f, destination, bk1, options).ok, false);
});

test("snapshots input and configuration, detects invalid transitions and overflow", () => {
  const input = data([node("a"), node("b")], [edge("a", "b", 12)]);
  const options = { configuration: { walkingSpeedMps: 1 } };
  const planner = createRoutePlanner(input, options);
  input.edges[0].distance = 900;
  options.configuration.walkingSpeedMps = 2;
  assert.equal(getRoute(planner, "a", "b").estimatedSeconds, 12);
  assert.equal(
    getRoute(createRoutePlanner(input, options), "a", "b").estimatedSeconds,
    450,
  );
  const other = { ...floor, id: "f2", level: 2 };
  assert.throws(() =>
    createRoutePlanner({
      ...data(
        [node("a"), node("b", 0, 0, { floor_id: "f2" })],
        [edge("a", "b", 2)],
      ),
      floors: [floor, other],
    }),
  );
  assert.throws(() =>
    createRoutePlanner(
      data([node("a"), node("b")], [edge("a", "b", Number.MAX_VALUE)]),
      { configuration: { walkingSpeedMps: Number.MIN_VALUE } },
    ),
  );
});

test("floor re-entry remains separate and malformed structures fail safely", () => {
  const upper = { ...floor, id: "upper", level: 2 };
  const graph = {
    floors: [floor, upper],
    nodes: [
      node("a", 0, 0, { node_type: "stairs" }),
      node("b", 0, 0, { floor_id: "upper", node_type: "stairs" }),
      node("c", 10, 0, { floor_id: "upper", node_type: "stairs" }),
      node("d", 10, 0, { node_type: "stairs" }),
    ],
    edges: [edge("a", "b", 5), edge("b", "c", 5), edge("c", "d", 5)],
  };
  const route = getRoute(createRoutePlanner(graph), "a", "d");
  assert.deepEqual(
    route.segments.map((s) => s.floorId),
    ["f", "upper", "f"],
  );
  assert.throws(() =>
    createRoutePlanner({ nodes: [null], floors: [], edges: [] }),
  );
  const log = console.error;
  console.error = () => {};
  try {
    assert.deepEqual(
      rankFacultyEntrances({ nodes: [null], floors: [], edges: [] }, "x", {
        validationMode: "tolerant",
      }),
      [],
    );
  } finally {
    console.error = log;
  }
});
