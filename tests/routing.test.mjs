import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  BRIDGE_PENALTY_SECONDS,
  LIFT_PENALTY_SECONDS,
  STAIRS_PENALTY_SECONDS,
  WALKING_SPEED_MPS,
  computeRoute,
  formatWalkingTime,
  rankFacultyEntrances,
} from "../lib/routing/engine.ts";
import { buildNavigateHref, parseQrStartCode } from "../lib/routing/qr.ts";

function buildMockCampusGraph() {
  const floors = [
    {
      id: "f-a0",
      block: "Blok A",
      level: 0,
      name: "Aras Bawah",
      svg_path: "/maps/block-a-l0.svg",
      svg_width: 1000,
      svg_height: 600,
    },
    {
      id: "f-a2",
      block: "Blok A",
      level: 2,
      name: "Aras Dua",
      svg_path: "/maps/block-a-l2.svg",
      svg_width: 1000,
      svg_height: 600,
    },
    {
      id: "f-b3",
      block: "Blok B",
      level: 3,
      name: "Aras Tiga",
      svg_path: "/maps/block-b-l3.svg",
      svg_width: 1000,
      svg_height: 600,
    },
    {
      id: "f-b2",
      block: "Blok B",
      level: 2,
      name: "Aras Dua",
      svg_path: "/maps/block-b-l2.svg",
      svg_width: 1000,
      svg_height: 600,
    },
  ];

  const nodes = [
    {
      id: "n-a0-ent",
      floor_id: "f-a0",
      x: 0,
      y: 0,
      node_type: "entrance",
      landmark_label: "Blok A Main Entrance",
    },
    {
      id: "n-a0-stairs",
      floor_id: "f-a0",
      x: 10,
      y: 0,
      node_type: "stairs",
      landmark_label: "Stairs A",
    },
    {
      id: "n-a0-lift",
      floor_id: "f-a0",
      x: 15,
      y: 5,
      node_type: "lift",
      landmark_label: "Lift A",
    },
    {
      id: "n-a2-stairs",
      floor_id: "f-a2",
      x: 10,
      y: 0,
      node_type: "stairs",
      landmark_label: "Stairs A",
    },
    {
      id: "n-a2-lift",
      floor_id: "f-a2",
      x: 15,
      y: 5,
      node_type: "lift",
      landmark_label: "Lift A",
    },
    {
      id: "n-a2-corridor",
      floor_id: "f-a2",
      x: 25,
      y: 0,
      node_type: "corridor",
      landmark_label: "MM1",
    },
    {
      id: "n-a2-bridge",
      floor_id: "f-a2",
      x: 40,
      y: 0,
      node_type: "block_connector",
      landmark_label: "LINK-A-TO-B",
    },
    {
      id: "n-b3-bridge",
      floor_id: "f-b3",
      x: 0,
      y: 0,
      node_type: "block_connector",
      landmark_label: "LINK-B-TO-A",
    },
    {
      id: "n-b3-lift",
      floor_id: "f-b3",
      x: 12,
      y: 0,
      node_type: "lift",
      landmark_label: "Lift B",
    },
    {
      id: "n-b2-lift",
      floor_id: "f-b2",
      x: 12,
      y: 0,
      node_type: "lift",
      landmark_label: "Lift B",
    },
    {
      id: "n-b2-bs3",
      floor_id: "f-b2",
      x: 24,
      y: 0,
      node_type: "room_door",
      landmark_label: null,
    },
    {
      id: "n-isolated",
      floor_id: "f-a0",
      x: 99,
      y: 99,
      node_type: "room_door",
      landmark_label: "Isolated Room",
    },
  ];

  const edges = [
    {
      id: "e1",
      from_node_id: "n-a0-ent",
      to_node_id: "n-a0-stairs",
      distance: 12,
      is_bidirectional: true,
    },
    {
      id: "e2",
      from_node_id: "n-a0-ent",
      to_node_id: "n-a0-lift",
      distance: 18,
      is_bidirectional: true,
    },
    {
      id: "e3",
      from_node_id: "n-a0-stairs",
      to_node_id: "n-a2-stairs",
      distance: 6,
      is_bidirectional: true,
    },
    {
      id: "e4",
      from_node_id: "n-a0-lift",
      to_node_id: "n-a2-lift",
      distance: 4,
      is_bidirectional: true,
    },
    {
      id: "e5",
      from_node_id: "n-a2-stairs",
      to_node_id: "n-a2-corridor",
      distance: 15,
      is_bidirectional: true,
    },
    {
      id: "e6",
      from_node_id: "n-a2-lift",
      to_node_id: "n-a2-corridor",
      distance: 14,
      is_bidirectional: true,
    },
    {
      id: "e7",
      from_node_id: "n-a2-corridor",
      to_node_id: "n-a2-bridge",
      distance: 15,
      is_bidirectional: true,
    },
    {
      id: "e8",
      from_node_id: "n-a2-bridge",
      to_node_id: "n-b3-bridge",
      distance: 20,
      is_bidirectional: true,
    },
    {
      id: "e9",
      from_node_id: "n-b3-bridge",
      to_node_id: "n-b3-lift",
      distance: 12,
      is_bidirectional: true,
    },
    {
      id: "e10",
      from_node_id: "n-b3-lift",
      to_node_id: "n-b2-lift",
      distance: 4,
      is_bidirectional: true,
    },
    {
      id: "e11",
      from_node_id: "n-b2-lift",
      to_node_id: "n-b2-bs3",
      distance: 12,
      is_bidirectional: true,
    },
  ];

  const rooms = [
    {
      code: "BS3",
      name: "Bilik Seminar 3",
      name_ms: "Bilik Seminar 3",
      graph_node_id: "n-b2-bs3",
    },
  ];

  return { floors, nodes, edges, rooms };
}

test("computes multi-floor cross-block route via bridge with walking time and landmark steps", () => {
  const data = buildMockCampusGraph();
  const result = computeRoute(data, "n-a0-ent", "n-b2-bs3");

  assert.equal(result.ok, true);
  if (!result.ok) return;

  const { route } = result;
  assert.equal(route.nodeIds[0], "n-a0-ent");
  assert.equal(route.nodeIds[route.nodeIds.length - 1], "n-b2-bs3");
  assert.equal(route.usesStairs, true);
  assert.equal(route.usesLift, true);
  assert.equal(route.crossesBridge, true);
  assert.equal(route.segments.length, 4);
  assert.deepEqual(
    route.floorsTraversed.map((floor) => `${floor.block}:${floor.level}`),
    ["Blok A:0", "Blok A:2", "Blok B:3", "Blok B:2"],
  );

  // Distance: 12 + 6 + 15 + 15 + 20 + 12 + 4 + 12 = 96m
  assert.equal(route.totalDistanceMeters, 96);
  const expectedSeconds = Math.round(
    96 / WALKING_SPEED_MPS +
      STAIRS_PENALTY_SECONDS +
      BRIDGE_PENALTY_SECONDS +
      LIFT_PENALTY_SECONDS,
  );
  assert.equal(route.estimatedSeconds, expectedSeconds);

  // Check landmark-enriched directions
  assert.ok(route.steps.some((step) => step.kind === "stairs"));
  assert.ok(
    route.steps.some(
      (step) =>
        step.kind === "bridge" &&
        step.instruction.includes("LINK-A-TO-B") &&
        step.instruction.includes("Blok B"),
    ),
  );
  assert.ok(
    route.steps.some(
      (step) =>
        step.kind === "walk" && step.instruction.includes("passing MM1"),
    ),
  );
  assert.ok(
    route.steps[route.steps.length - 1]?.instruction.includes(
      "BS3 (Bilik Seminar 3)",
    ),
  );
});

test("avoids stairs and routes via lift when accessibleOnly is enabled", () => {
  const data = buildMockCampusGraph();
  const result = computeRoute(data, "n-a0-ent", "n-b2-bs3", {
    accessibleOnly: true,
  });

  assert.equal(result.ok, true);
  if (!result.ok) return;

  assert.equal(result.route.usesStairs, false);
  assert.equal(result.route.usesLift, true);
  assert.equal(result.route.nodeIds.includes("n-a0-stairs"), false);
  assert.equal(result.route.nodeIds.includes("n-a0-lift"), true);
});

test("handles same start and destination node cleanly", () => {
  const data = buildMockCampusGraph();
  const result = computeRoute(data, "n-b2-bs3", "n-b2-bs3");

  assert.equal(result.ok, true);
  if (!result.ok) return;

  assert.equal(result.route.totalDistanceMeters, 0);
  assert.equal(result.route.estimatedSeconds, 0);
  assert.equal(result.route.estimatedLabel, "0 min");
  assert.equal(result.route.steps.length, 1);
  assert.equal(result.route.steps[0]?.kind, "arrive");
});

test("returns typed errors for missing nodes and unreachable destinations", () => {
  const data = buildMockCampusGraph();

  const missingStart = computeRoute(data, "does-not-exist", "n-b2-bs3");
  assert.equal(missingStart.ok, false);
  if (!missingStart.ok) {
    assert.equal(missingStart.reason, "missing_start");
  }

  const missingDest = computeRoute(data, "n-a0-ent", "does-not-exist");
  assert.equal(missingDest.ok, false);
  if (!missingDest.ok) {
    assert.equal(missingDest.reason, "missing_destination");
  }

  const unreachable = computeRoute(data, "n-a0-ent", "n-isolated");
  assert.equal(unreachable.ok, false);
  if (!unreachable.ok) {
    assert.equal(unreachable.reason, "no_path");
  }
});

test("formats walking times cleanly", () => {
  assert.equal(formatWalkingTime(0), "0 min");
  assert.equal(formatWalkingTime(25), "< 1 min");
  assert.equal(formatWalkingTime(60), "1 min");
  assert.equal(formatWalkingTime(125), "3 min");
});

test("parses QR checkpoint codes from URLs, relative paths, and raw codes", () => {
  assert.equal(
    parseQrStartCode("https://indoornavi.vercel.app/navigate?start=QR_BLOK_A_L0"),
    "QR_BLOK_A_L0",
  );
  assert.equal(
    parseQrStartCode("/navigate?start=QR_BRIDGE_A2&dest=BS3"),
    "QR_BRIDGE_A2",
  );
  assert.equal(parseQrStartCode("  QR-LIFT-B2  "), "QR-LIFT-B2");

  // Rejects invalid / unsafe payloads
  assert.equal(parseQrStartCode(""), null);
  assert.equal(parseQrStartCode("javascript:alert(1)"), null);
  assert.equal(parseQrStartCode("https://example.com/navigate"), null);
  assert.equal(parseQrStartCode("bad code with spaces!"), null);
});

test("builds clean /navigate hrefs", () => {
  assert.equal(buildNavigateHref({}), "/navigate");
  assert.equal(
    buildNavigateHref({ dest: "BS3" }),
    "/navigate?dest=BS3",
  );
  assert.equal(
    buildNavigateHref({ start: "QR_BLOK_A_L0", dest: "BS3" }),
    "/navigate?start=QR_BLOK_A_L0&dest=BS3",
  );
});

test("full FCSIT 6-floor graph reaches all 45 confirmed rooms and verifies SVGs", () => {
  const fixturePath = path.resolve(
    process.cwd(),
    "tests",
    "fixtures",
    "fsktm-graph.json",
  );
  const fixture = JSON.parse(fs.readFileSync(fixturePath, "utf8"));

  assert.equal(fixture.floors.length, 6);
  assert.equal(fixture.roomBindings.length, 45);
  assert.ok(fixture.checkpoints.length >= 6);

  // Verify every floor SVG file exists and contains all room polygon IDs for that floor
  const svgContents = new Map();
  for (const floor of fixture.floors) {
    const absSvg = path.resolve(
      process.cwd(),
      "public",
      floor.svg_path.replace(/^\//, ""),
    );
    assert.ok(fs.existsSync(absSvg), `Missing floor SVG: ${absSvg}`);
    svgContents.set(floor.id, fs.readFileSync(absSvg, "utf8"));
  }

  const nodesById = new Map(fixture.nodes.map((n) => [n.id, n]));
  const rooms = fixture.roomBindings.map((rb) => ({
    code: rb.code,
    name: rb.code,
    name_ms: rb.code,
    graph_node_id: rb.graph_node_id,
  }));

  const graphData = {
    floors: fixture.floors,
    nodes: fixture.nodes,
    edges: fixture.edges,
    rooms,
  };

  const kk8Checkpoint = fixture.checkpoints.find(
    (cp) => cp.code === "QR_BLOK_B_KK8",
  );
  assert.ok(kk8Checkpoint, "Expected QR_BLOK_B_KK8 checkpoint");

  for (const binding of fixture.roomBindings) {
    const node = nodesById.get(binding.graph_node_id);
    assert.ok(node, `Missing graph node for ${binding.code}`);
    const floorSvg = svgContents.get(node.floor_id);
    assert.ok(
      floorSvg && floorSvg.includes(`id="${binding.svg_element_id}"`),
      `SVG for ${binding.code} missing id="${binding.svg_element_id}"`,
    );

    const routeRes = computeRoute(
      graphData,
      kk8Checkpoint.node_id,
      binding.graph_node_id,
    );
    assert.equal(
      routeRes.ok,
      true,
      `Expected route from KK8 entrance to ${binding.code}`,
    );
    if (routeRes.ok) {
      for (const step of routeRes.route.steps) {
        assert.ok(step.floorId, "Step missing floorId");
        assert.ok(Number.isFinite(step.x) && Number.isFinite(step.y));
      }
    }
  }

  // Step-free route from KK8 Bus Stop (Blok B L0) to MM1 (Blok A L2) uses Lift B + Upper Bridge
  const mm1 = fixture.roomBindings.find((r) => r.code === "MM1");
  assert.ok(mm1);
  const stepFreeMm1 = computeRoute(
    graphData,
    kk8Checkpoint.node_id,
    mm1.graph_node_id,
    { accessibleOnly: true },
  );
  assert.equal(stepFreeMm1.ok, true);
  if (stepFreeMm1.ok) {
    assert.equal(stepFreeMm1.route.usesStairs, false);
    assert.equal(stepFreeMm1.route.usesLift, true);
    assert.equal(stepFreeMm1.route.crossesBridge, true);
  }

  // MM1 -> BK1 goes straight down Blok A Main Staircase in normal mode, and has no step-free path (ground link has steps)
  const bk1 = fixture.roomBindings.find((r) => r.code === "BK1");
  assert.ok(bk1);
  const directMm1Bk1 = computeRoute(
    graphData,
    mm1.graph_node_id,
    bk1.graph_node_id,
    { accessibleOnly: false },
  );
  assert.equal(directMm1Bk1.ok, true);
  if (directMm1Bk1.ok) {
    assert.equal(directMm1Bk1.route.usesStairs, true);
    assert.equal(directMm1Bk1.route.crossesBridge, false);
    assert.ok(directMm1Bk1.route.totalDistanceMeters < 50);
  }

  const stepFreeMm1Bk1 = computeRoute(
    graphData,
    mm1.graph_node_id,
    bk1.graph_node_id,
    { accessibleOnly: true },
  );
  assert.equal(stepFreeMm1Bk1.ok, false);

  // Blok A Aras Tiga (BK2) has no lift access so step-free mode returns no_path
  const bk2 = fixture.roomBindings.find((r) => r.code === "BK2");
  assert.ok(bk2);
  const stepFreeBk2 = computeRoute(
    graphData,
    kk8Checkpoint.node_id,
    bk2.graph_node_id,
    { accessibleOnly: true },
  );
  assert.equal(stepFreeBk2.ok, false);

  // Ranked faculty entrances return fastest entrance first
  const stroustrup1 = fixture.roomBindings.find(
    (r) => r.code === "STROUSTRUP-1",
  );
  assert.ok(stroustrup1);
  const ranked = rankFacultyEntrances(graphData, stroustrup1.graph_node_id);
  assert.ok(ranked.length >= 5);
  for (let i = 1; i < ranked.length; i += 1) {
    assert.ok(ranked[i - 1].estimatedSeconds <= ranked[i].estimatedSeconds);
  }
});
