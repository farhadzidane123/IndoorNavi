import { aStar } from "ngraph.path";
import type {
  ResolvedNavigationNode,
  RouteFloorSegment,
  RouteLeg,
  RouteResult,
  RoutingOptions,
} from "../../types/domain.ts";
import { generateDirections } from "./directions.ts";
import { buildNavigationGraph } from "./graph.ts";

function buildFloorSegments(
  nodes: readonly ResolvedNavigationNode[],
): RouteFloorSegment[] {
  const segments: RouteFloorSegment[] = [];
  for (const node of nodes) {
    const point = { nodeId: node.id, x: node.x, y: node.y };
    const segment = segments.at(-1);
    if (segment?.floorId === node.floorId) {
      segment.points.push(point);
    } else {
      // A later return to a floor is a separate segment, never a shortcut
      // polyline connecting unrelated entry and exit points on that floor.
      segments.push({ floorId: node.floorId, points: [point] });
    }
  }
  return segments;
}

export function createRoutePlanner(
  input: unknown,
  options: Partial<RoutingOptions> = {},
): {
  findRoute: (startNodeId: string, destinationNodeId: string) => RouteResult;
} {
  const graph = buildNavigationGraph(input, options);
  const pathFinder = aStar(graph, {
    oriented: true,
    // Floor SVG coordinates may use different scales and origins. A zero
    // heuristic gives Dijkstra's optimal route without assuming metre geometry.
    heuristic: () => 0,
    distance: (_from, _to, link) => link.data.estimatedSeconds,
  });

  return {
    findRoute(startNodeId, destinationNodeId): RouteResult {
      if (!graph.getNode(startNodeId)) {
        return {
          ok: false,
          error: {
            code: "unknown_start",
            message: "Starting point not found.",
          },
        };
      }
      if (!graph.getNode(destinationNodeId)) {
        return {
          ok: false,
          error: {
            code: "unknown_destination",
            message: "Destination not found.",
          },
        };
      }

      // ngraph.path returns destination first; consumers need start first.
      const nodes = pathFinder
        .find(startNodeId, destinationNodeId)
        .map((node) => node.data)
        .reverse();
      if (nodes.length === 0) {
        return {
          ok: false,
          error: {
            code: "no_route",
            message: "No route connects these locations.",
          },
        };
      }

      const legs: RouteLeg[] = [];
      for (let index = 1; index < nodes.length; index += 1) {
        const from = nodes[index - 1];
        const to = nodes[index];
        if (!from || !to) throw new Error("Missing route waypoint.");
        const link = graph.getLink(from.id, to.id);
        if (!link) throw new Error("Missing route connection.");
        legs.push({
          ...link.data,
          fromNodeId: from.id,
          toNodeId: to.id,
          fromFloorId: from.floorId,
          toFloorId: to.floorId,
        });
      }

      return {
        ok: true,
        route: {
          nodeIds: nodes.map((node) => node.id),
          legs,
          segments: buildFloorSegments(nodes),
          totalDistanceMeters: legs.reduce(
            (sum, leg) => sum + leg.distanceMeters,
            0,
          ),
          estimatedWalkingSeconds: legs.reduce(
            (sum, leg) => sum + leg.estimatedSeconds,
            0,
          ),
          directions: generateDirections(nodes, legs),
        },
      };
    },
  };
}
