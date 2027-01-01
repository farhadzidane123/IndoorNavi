import { z } from "zod";
import type {
  NavigationGraphData,
  RoutingConfiguration,
} from "../../types/domain.ts";
import { getTransitionPenaltySeconds } from "./timing.ts";

export type ValidationIssue = { message: string; fatal: boolean };

export function validateNavigationData(
  data: NavigationGraphData,
  config: RoutingConfiguration,
) {
  const shape = z.object({
    floors: z.array(z.object({ id: z.string() }).passthrough()),
    nodes: z.array(z.object({ id: z.string() }).passthrough()),
    edges: z.array(z.object({ id: z.string() }).passthrough()),
    rooms: z
      .array(
        z
          .object({ code: z.string(), graph_node_id: z.string().nullable() })
          .passthrough(),
      )
      .optional(),
  });
  if (!shape.safeParse(data).success)
    return {
      data: { floors: [], nodes: [], edges: [] },
      issues: [{ message: "Malformed navigation data structure", fatal: true }],
      fatal: true,
    };
  const issues: ValidationIssue[] = [];
  const report = (message: string, fatal = false) =>
    issues.push({ message, fatal });
  const floors = new Map(data.floors.map((f) => [f.id, f]));
  const nodes = new Map(data.nodes.map((n) => [n.id, n]));
  const kinds = new Set([
    "room_door",
    "corridor",
    "junction",
    "stairs",
    "lift",
    "entrance",
    "block_connector",
    "qr_checkpoint",
  ]);
  for (const [name, items] of [
    ["floor", data.floors],
    ["node", data.nodes],
    ["edge", data.edges],
  ] as const) {
    const seen = new Set<string>();
    for (const item of items) {
      if (typeof item.id !== "string" || !item.id.trim() || seen.has(item.id))
        report("Invalid or duplicate " + name + " ID", true);
      seen.add(item.id);
    }
  }
  const locations = new Set<string>();
  for (const f of data.floors) {
    const key = JSON.stringify([f.block, f.level]);
    if (
      !Number.isSafeInteger(f.level) ||
      typeof f.block !== "string" ||
      !f.block.trim() ||
      (f.name !== null && typeof f.name !== "string") ||
      locations.has(key)
    )
      report("Invalid or duplicate floor location", true);
    locations.add(key);
  }
  for (const n of data.nodes) {
    if (
      !floors.has(n.floor_id) ||
      !Number.isFinite(n.x) ||
      !Number.isFinite(n.y) ||
      Math.abs(n.x) > Number.MAX_SAFE_INTEGER ||
      Math.abs(n.y) > Number.MAX_SAFE_INTEGER ||
      (n.landmark_label !== null && typeof n.landmark_label !== "string") ||
      !kinds.has(n.node_type)
    )
      report("Invalid node: " + n.id, true);
  }
  const arcs = new Set<string>();
  let totalDistance = 0,
    totalCost = 0,
    totalWeight = 0;
  const edges = data.edges.filter((e) => {
    const from = nodes.get(e.from_node_id),
      to = nodes.get(e.to_node_id);
    if (
      !from ||
      !to ||
      from.id === to.id ||
      !Number.isFinite(e.distance) ||
      e.distance < 0 ||
      typeof e.is_bidirectional !== "boolean"
    ) {
      report("Invalid edge: " + e.id);
      return false;
    }
    const af = floors.get(from.floor_id),
      bf = floors.get(to.floor_id);
    if (!af || !bf) return false;
    if (from.floor_id !== to.floor_id) {
      const valid =
        af.block !== bf.block
          ? from.node_type === "block_connector" &&
            to.node_type === "block_connector"
          : from.node_type === to.node_type &&
            (from.node_type === "lift" || from.node_type === "stairs");
      if (!valid) {
        report("Invalid floor connection: " + e.id);
        return false;
      }
    }
    const keys = [JSON.stringify([from.id, to.id])];
    if (e.is_bidirectional) keys.push(JSON.stringify([to.id, from.id]));
    if (keys.some((k) => arcs.has(k))) {
      report("Ambiguous directed edge: " + e.id, true);
      return false;
    }
    keys.forEach((k) => arcs.add(k));
    totalDistance += e.distance;
    const penalty = getTransitionPenaltySeconds(
      from,
      to,
      floors,
      config,
    ).seconds;
    totalCost += e.distance / config.walkingSpeedMps + penalty;
    totalWeight += e.distance + penalty * config.walkingSpeedMps;
    if (!Number.isFinite(totalWeight))
      report("Navigation search weight overflow", true);
    if (!Number.isFinite(totalDistance) || !Number.isFinite(totalCost)) {
      report("Navigation cost overflow", true);
      return false;
    }
    return true;
  });
  return {
    data: { ...data, edges },
    issues,
    fatal: issues.some((i) => i.fatal),
  };
}
