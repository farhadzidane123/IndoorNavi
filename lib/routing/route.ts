import ngraphPath, { type PathFinder } from "ngraph.path";
import type { Graph, Link, Node } from "ngraph.graph";
import type {
  NavigationGraphData,
  NavigationNode,
  NavigationFloor,
  RoutingOptions,
  RouteComputationResult,
} from "../../types/domain.ts";
import { buildNavigationGraph, type EdgeLinkData } from "./graph.ts";
import { validateNavigationData } from "./validation.ts";
import { formatFloorLabel, describeNode, describeRoute } from "./directions.ts";
import {
  getTransitionPenaltySeconds,
  resolveRoutingConfiguration,
} from "./timing.ts";
import { isConnectionBlocked } from "./accessibility.ts";
import { createSafeHeuristic } from "./heuristic.ts";
export function createRoutePlanner(
  input: NavigationGraphData,
  options: RoutingOptions = {},
) {
  const config = resolveRoutingConfiguration(options.configuration);
  const snapshot = structuredClone(input);
  const settings = { ...options, configuration: config };
  const checked = validateNavigationData(snapshot, config);
  const strict =
    (options.validationMode ??
      (process.env.NODE_ENV === "production" ? "tolerant" : "strict")) ===
    "strict";
  if (checked.issues.length) {
    if (strict)
      throw new Error(checked.issues.map((i) => i.message).join("; "));
    console.error("Navigation data validation", checked.issues);
  }
  const graph = checked.fatal
    ? buildNavigationGraph([], [])
    : buildNavigationGraph(checked.data.nodes, checked.data.edges);
  const pathFinder = makePathFinder(graph, checked.data, settings, config);
  return {
    isValid: !checked.fatal,
    issues: checked.issues,
    findRoute(start: string, destination: string): RouteComputationResult {
      if (checked.fatal)
        return {
          ok: false,
          reason: "no_path",
          message: "Navigation data is invalid. Please try again later.",
        };
      return computePreparedRoute(
        checked.data,
        start,
        destination,
        settings,
        pathFinder,
      );
    },
  };
}
function computePreparedRoute(
  data: NavigationGraphData,
  startNodeId: string,
  destinationNodeId: string,
  options: RoutingOptions,
  pathFinder: PathFinder<NavigationNode>,
): RouteComputationResult {
  const floorsById = new Map<string, NavigationFloor>();
  for (const floor of data.floors) {
    floorsById.set(floor.id, floor);
  }

  const nodesById = new Map<string, NavigationNode>();
  for (const node of data.nodes) {
    nodesById.set(node.id, node);
  }

  const startNode = nodesById.get(startNodeId);
  if (!startNode) {
    return {
      ok: false,
      reason: "missing_start",
      message:
        "The selected starting point is not linked to the navigation graph.",
    };
  }

  const destinationNode = nodesById.get(destinationNodeId);
  if (!destinationNode) {
    return {
      ok: false,
      reason: "missing_destination",
      message:
        "The selected destination room is not linked to the navigation graph yet.",
    };
  }

  const roomLabelByNodeId = new Map<string, string>();
  for (const room of data.rooms ?? []) {
    if (room.graph_node_id) {
      const displayName = room.name_ms ?? room.name;
      roomLabelByNodeId.set(
        room.graph_node_id,
        displayName ? `${room.code} (${displayName})` : room.code,
      );
    }
  }

  if (startNodeId === destinationNodeId) {
    const floor = floorsById.get(startNode.floor_id);
    const block = floor?.block ?? "Unknown block";
    const floorName = formatFloorLabel(floor);
    const label = describeNode(startNode, roomLabelByNodeId);

    return {
      ok: true,
      route: {
        nodeIds: [startNode.id],
        segments: [
          {
            floorId: startNode.floor_id,
            block,
            level: floor?.level ?? 0,
            floorName,
            nodeIds: [startNode.id],
            points: [{ x: Number(startNode.x), y: Number(startNode.y) }],
          },
        ],
        steps: [
          {
            id: "step-0",
            kind: "arrive",
            instruction: `You are already at ${label}.`,
            shortLabel: `At ${label}`,
            floorId: startNode.floor_id,
            x: Number(startNode.x),
            y: Number(startNode.y),
            block,
            floorName,
            distanceMeters: 0,
            landmark: label,
          },
        ],
        totalDistanceMeters: 0,
        estimatedSeconds: 0,
        estimatedLabel: "0 min",
        floorChanges: 0,
        floorsTraversed: [
          {
            floorId: startNode.floor_id,
            block,
            level: floor?.level ?? 0,
            name: floorName,
          },
        ],
        usesStairs: false,
        usesLift: false,
        crossesBridge: false,
      },
    };
  }

  const config = resolveRoutingConfiguration(options.configuration);
  // ngraph.path returns nodes from destination back to start
  const rawPath = pathFinder.find(startNodeId, destinationNodeId);
  const reachedStart =
    rawPath.length >= 2 &&
    rawPath[0]?.data.id === destinationNodeId &&
    rawPath[rawPath.length - 1]?.data.id === startNodeId;

  if (!reachedStart) {
    return {
      ok: false,
      reason: "no_path",
      message: options.accessibleOnly
        ? "No step-free route is available between these points (Blok A has no lift and the ground inter-block walkway has steps). Try disabling the step-free filter."
        : "No walkable route was found between the selected points.",
    };
  }

  const orderedNodes = rawPath.map((item) => item.data).reverse();

  // Lookup edge distances along the chosen path
  const edgeDistanceLookup = new Map<string, number>();
  for (const edge of data.edges) {
    const distance = edge.distance;
    edgeDistanceLookup.set(
      `${edge.from_node_id}->${edge.to_node_id}`,
      distance,
    );
    if (edge.is_bidirectional) {
      edgeDistanceLookup.set(
        `${edge.to_node_id}->${edge.from_node_id}`,
        distance,
      );
    }
  }

  return describeRoute(data, orderedNodes, edgeDistanceLookup, config);
}

function makePathFinder(
  graph: Graph<NavigationNode, EdgeLinkData>,
  data: NavigationGraphData,
  options: RoutingOptions,
  config: ReturnType<typeof resolveRoutingConfiguration>,
) {
  const floorsById = new Map(data.floors.map((f) => [f.id, f]));
  const { aStar } = ngraphPath;

  const pathFinder = aStar<NavigationNode, EdgeLinkData>(graph, {
    oriented: true,
    blocked(
      fromNode: Node<NavigationNode>,
      toNode: Node<NavigationNode>,
    ): boolean {
      return isConnectionBlocked(
        fromNode.data,
        toNode.data,
        floorsById,
        options.accessibleOnly ?? false,
      );
    },
    distance(
      fromNode: Node<NavigationNode>,
      toNode: Node<NavigationNode>,
      link: Link<EdgeLinkData>,
    ): number {
      const baseDistance = link.data?.distance ?? 0;
      const penalty = getTransitionPenaltySeconds(
        fromNode.data,
        toNode.data,
        floorsById,
      );
      return baseDistance + penalty.seconds * config.walkingSpeedMps;
    },
    heuristic: createSafeHeuristic(
      graph,
      floorsById,
      config,
      options.accessibleOnly ?? false,
    ),
  });

  return pathFinder;
}
