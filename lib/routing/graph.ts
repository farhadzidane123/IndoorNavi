import createGraph, { type Graph } from "ngraph.graph";
import { z } from "zod";
import {
  NAVIGATION_NODE_KINDS,
  type ResolvedNavigationNode,
  type RoutingOptions,
  type TraversalKind,
} from "../../types/domain.ts";
import { estimateTraversalSeconds, resolveRoutingOptions } from "./timing.ts";

const identifier = z.string().trim().min(1);
const graphSchema = z.object({
  floors: z.array(
    z.object({
      id: identifier,
      block: identifier,
      level: z.number().int(),
      name: identifier,
    }),
  ),
  nodes: z.array(
    z.object({
      id: identifier,
      floorId: identifier,
      x: z.number().finite(),
      y: z.number().finite(),
      kind: z.enum(NAVIGATION_NODE_KINDS),
      landmarkLabel: z.string().trim().min(1).nullable().default(null),
    }),
  ),
  edges: z.array(
    z.object({
      id: identifier,
      fromNodeId: identifier,
      toNodeId: identifier,
      distanceMeters: z.number().finite().nonnegative(),
      bidirectional: z.boolean().default(true),
    }),
  ),
});

export type NavigationLinkData = {
  edgeId: string;
  kind: TraversalKind;
  distanceMeters: number;
  estimatedSeconds: number;
};

export type NavigationGraph = Graph<ResolvedNavigationNode, NavigationLinkData>;

function assertUniqueIds(items: readonly { id: string }[], kind: string) {
  const ids = new Set<string>();
  for (const { id } of items) {
    if (ids.has(id)) throw new Error(`Duplicate ${kind} ID: ${id}`);
    ids.add(id);
  }
}

function getTraversalKind(
  from: ResolvedNavigationNode,
  to: ResolvedNavigationNode,
): TraversalKind {
  if (from.floorId === to.floorId) return "walk";
  if (from.floor.block !== to.floor.block) {
    if (from.kind === "block_connector" && to.kind === "block_connector") {
      return "bridge";
    }
  } else if (from.kind === to.kind) {
    if (from.kind === "stairs" || from.kind === "lift") return from.kind;
  }
  throw new Error(`Invalid floor connection: ${from.id} -> ${to.id}`);
}

// Build once for a graph snapshot. The caller replaces the planner when map
// data changes; no process-global cache can accidentally serve stale layouts.
export function buildNavigationGraph(
  input: unknown,
  options: Partial<RoutingOptions> = {},
): NavigationGraph {
  const data = graphSchema.parse(input);
  const settings = resolveRoutingOptions(options);
  assertUniqueIds(data.floors, "floor");
  assertUniqueIds(data.nodes, "node");
  assertUniqueIds(data.edges, "edge");

  const floorLocations = new Set<string>();
  for (const floor of data.floors) {
    const location = JSON.stringify([floor.block, floor.level]);
    if (floorLocations.has(location)) {
      throw new Error(`Duplicate block/floor: ${floor.block}, ${floor.level}`);
    }
    floorLocations.add(location);
  }

  const floors = new Map(data.floors.map((floor) => [floor.id, floor]));
  const graph = createGraph<ResolvedNavigationNode, NavigationLinkData>();
  for (const node of data.nodes) {
    const floor = floors.get(node.floorId);
    if (!floor) throw new Error(`Unknown floor for node: ${node.id}`);
    graph.addNode(node.id, { ...node, floor });
  }

  let totalDistance = 0;
  let totalSeconds = 0;
  function addLink(from: string, to: string, link: NavigationLinkData) {
    // ngraph.graph otherwise silently overwrites overlapping directed links.
    if (graph.getLink(from, to)) {
      throw new Error(`Duplicate directed connection: ${from} -> ${to}`);
    }
    graph.addLink(from, to, link);
  }

  for (const edge of data.edges) {
    const from = graph.getNode(edge.fromNodeId)?.data;
    const to = graph.getNode(edge.toNodeId)?.data;
    if (!from || !to) throw new Error(`Unknown endpoint for edge: ${edge.id}`);
    if (from.id === to.id) throw new Error(`Self-loop edge: ${edge.id}`);
    const kind = getTraversalKind(from, to);
    const estimatedSeconds = estimateTraversalSeconds(
      edge.distanceMeters,
      kind,
      settings,
    );
    totalDistance += edge.distanceMeters;
    totalSeconds += estimatedSeconds;
    if (!Number.isFinite(totalDistance) || !Number.isFinite(totalSeconds)) {
      throw new RangeError("Graph weights exceed the supported numeric range.");
    }
    const link = {
      edgeId: edge.id,
      kind,
      distanceMeters: edge.distanceMeters,
      estimatedSeconds,
    };
    addLink(from.id, to.id, link);
    if (edge.bidirectional) addLink(to.id, from.id, link);
  }
  return graph;
}
