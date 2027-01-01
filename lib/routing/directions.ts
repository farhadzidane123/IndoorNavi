import type {
  NavigationFloor,
  NavigationNode,
  NavigationGraphData,
  ComputedRoute,
  DirectionStep,
  RouteFloorSegment,
  RouteComputationResult,
  RoutingConfiguration,
} from "../../types/domain.ts";
import { formatWalkingTime, getTransitionPenaltySeconds } from "./timing.ts";
export function formatFloorLabel(floor: NavigationFloor | undefined): string {
  if (!floor) {
    return "Unknown floor";
  }
  return floor.name?.trim() || `Level ${floor.level}`;
}

export function describeNode(
  node: NavigationNode,
  roomLabelByNodeId: Map<string, string>,
): string {
  const roomLabel = roomLabelByNodeId.get(node.id);
  if (roomLabel) {
    return roomLabel;
  }
  if (node.landmark_label?.trim()) {
    return node.landmark_label.trim();
  }
  switch (node.node_type) {
    case "entrance":
      return "Entrance";
    case "stairs":
      return "Stairs";
    case "lift":
      return "Lift";
    case "block_connector":
      return "Inter-block bridge";
    case "qr_checkpoint":
      return "QR checkpoint";
    case "room_door":
      return "Room";
    default:
      return "Corridor";
  }
}

export function describeRoute(
  data: NavigationGraphData,
  orderedNodes: NavigationNode[],
  edgeDistanceLookup: Map<string, number>,
  config: RoutingConfiguration,
): RouteComputationResult {
  const floorsById = new Map(data.floors.map((f) => [f.id, f]));
  const roomLabelByNodeId = new Map<string, string>();
  for (const room of data.rooms ?? []) {
    if (room.graph_node_id) {
      const label = room.name_ms ?? room.name;
      roomLabelByNodeId.set(
        room.graph_node_id,
        label ? room.code + " (" + label + ")" : room.code,
      );
    }
  }
  const startNode = orderedNodes[0]!;
  const destinationNode = orderedNodes.at(-1)!;
  const nodeIds = orderedNodes.map((n) => n.id);
  // Group into per-floor polyline segments
  const segments: RouteFloorSegment[] = [];
  const floorsTraversed: ComputedRoute["floorsTraversed"] = [];
  const seenFloors = new Set<string>();

  for (const node of orderedNodes) {
    const floor = floorsById.get(node.floor_id);
    const block = floor?.block ?? "Unknown block";
    const level = floor?.level ?? 0;
    const floorName = formatFloorLabel(floor);

    if (!seenFloors.has(node.floor_id)) {
      seenFloors.add(node.floor_id);
      floorsTraversed.push({
        floorId: node.floor_id,
        block,
        level,
        name: floorName,
      });
    }

    const lastSegment = segments[segments.length - 1];
    if (lastSegment && lastSegment.floorId === node.floor_id) {
      lastSegment.nodeIds.push(node.id);
      lastSegment.points.push({ x: Number(node.x), y: Number(node.y) });
    } else {
      segments.push({
        floorId: node.floor_id,
        block,
        level,
        floorName,
        nodeIds: [node.id],
        points: [{ x: Number(node.x), y: Number(node.y) }],
      });
    }
  }

  // Generate human-readable steps & calculate distance/time
  const steps: DirectionStep[] = [];
  let totalDistanceMeters = 0;
  let totalPenaltySeconds = 0;
  let floorChanges = 0;
  let usesStairs = false;
  let usesLift = false;
  let crossesBridge = false;

  const startFloor = floorsById.get(startNode.floor_id);
  const startLabel = describeNode(startNode, roomLabelByNodeId);
  steps.push({
    id: "step-start",
    kind: "start",
    instruction: `Start at ${startLabel} (${startFloor?.block ?? "FCSIT"}, ${formatFloorLabel(startFloor)}).`,
    shortLabel: `Start · ${startLabel}`,
    floorId: startNode.floor_id,
    x: Number(startNode.x),
    y: Number(startNode.y),
    block: startFloor?.block ?? "FCSIT",
    floorName: formatFloorLabel(startFloor),
    distanceMeters: 0,
    landmark: startLabel,
  });

  let pendingWalkDistance = 0;
  let pendingLandmarks: string[] = [];

  const flushWalkStep = (targetNode: NavigationNode, stepIndex: number) => {
    if (pendingWalkDistance <= 0 && pendingLandmarks.length === 0) {
      return;
    }
    const floor = floorsById.get(targetNode.floor_id);
    const roundedDist = Math.round(pendingWalkDistance);
    const targetLabel = describeNode(targetNode, roomLabelByNodeId);
    const landmarkClause =
      pendingLandmarks.length > 0
        ? ` passing ${pendingLandmarks.join(", ")}`
        : "";
    const distanceClause = roundedDist > 0 ? ` (~${roundedDist} m)` : "";

    steps.push({
      id: `step-walk-${stepIndex}`,
      kind: "walk",
      instruction: `Walk toward ${targetLabel}${landmarkClause}${distanceClause}.`,
      shortLabel: `Walk to ${targetLabel}${roundedDist > 0 ? ` (${roundedDist} m)` : ""}`,
      floorId: targetNode.floor_id,
      x: Number(targetNode.x),
      y: Number(targetNode.y),
      block: floor?.block ?? "FCSIT",
      floorName: formatFloorLabel(floor),
      distanceMeters: roundedDist,
      landmark: targetLabel,
    });

    pendingWalkDistance = 0;
    pendingLandmarks = [];
  };

  for (let i = 0; i < orderedNodes.length - 1; i += 1) {
    const current = orderedNodes[i]!;
    const next = orderedNodes[i + 1]!;
    const edgeDistance =
      edgeDistanceLookup.get(`${current.id}->${next.id}`) ?? 0;
    totalDistanceMeters += edgeDistance;

    const transition = getTransitionPenaltySeconds(
      current,
      next,
      floorsById,
      config,
    );
    if (transition.kind) {
      flushWalkStep(current, i);
      totalPenaltySeconds += transition.seconds;

      const fromFloor = floorsById.get(current.floor_id);
      const toFloor = floorsById.get(next.floor_id);
      const fromBlock = fromFloor?.block ?? "FCSIT";
      const fromFloorName = formatFloorLabel(fromFloor);
      const toBlock = toFloor?.block ?? "FCSIT";
      const toFloorName = formatFloorLabel(toFloor);
      const transitionLandmark =
        current.landmark_label?.trim() || next.landmark_label?.trim();

      if (transition.kind === "bridge") {
        crossesBridge = true;
        const bridgeLabel = transitionLandmark || "inter-block bridge";
        steps.push({
          id: `step-bridge-${i}`,
          kind: "bridge",
          instruction: `Cross ${bridgeLabel} from ${fromBlock} (${fromFloorName}) to ${toBlock} (${toFloorName}).`,
          shortLabel: `Cross bridge → ${toBlock} · ${toFloorName}`,
          floorId: current.floor_id,
          x: Number(current.x),
          y: Number(current.y),
          toFloorId: next.floor_id,
          toBlock,
          toFloorName,
          block: toBlock,
          floorName: toFloorName,
          distanceMeters: Math.round(edgeDistance),
          landmark: bridgeLabel,
        });
      } else if (transition.kind === "lift") {
        usesLift = true;
        floorChanges += 1;
        const liftLabel = transitionLandmark || "the lift";
        const directionWord =
          (toFloor?.level ?? 0) > (fromFloor?.level ?? 0) ? "up" : "down";
        steps.push({
          id: `step-lift-${i}`,
          kind: "lift",
          instruction: `Take ${liftLabel} ${directionWord} to ${toFloorName} (${toBlock}).`,
          shortLabel: `Lift ${directionWord} → ${toFloorName}`,
          floorId: current.floor_id,
          x: Number(current.x),
          y: Number(current.y),
          toFloorId: next.floor_id,
          toBlock,
          toFloorName,
          block: toBlock,
          floorName: toFloorName,
          distanceMeters: Math.round(edgeDistance),
          landmark: liftLabel,
        });
      } else if (transition.kind === "stairs") {
        usesStairs = true;
        floorChanges += 1;
        const stairsLabel = transitionLandmark || "the stairs";
        const directionWord =
          (toFloor?.level ?? 0) > (fromFloor?.level ?? 0) ? "up" : "down";
        steps.push({
          id: `step-stairs-${i}`,
          kind: "stairs",
          instruction: `Take ${stairsLabel} ${directionWord} to ${toFloorName} (${toBlock}).`,
          shortLabel: `Stairs ${directionWord} → ${toFloorName}`,
          floorId: current.floor_id,
          x: Number(current.x),
          y: Number(current.y),
          toFloorId: next.floor_id,
          toBlock,
          toFloorName,
          block: toBlock,
          floorName: toFloorName,
          distanceMeters: Math.round(edgeDistance),
          landmark: stairsLabel,
        });
      }
    } else {
      pendingWalkDistance += edgeDistance;
      if (
        i + 1 < orderedNodes.length - 1 &&
        next.landmark_label?.trim() &&
        !pendingLandmarks.includes(next.landmark_label.trim())
      ) {
        pendingLandmarks.push(next.landmark_label.trim());
      }
    }
  }

  flushWalkStep(destinationNode, orderedNodes.length);

  const destFloor = floorsById.get(destinationNode.floor_id);
  const destLabel = describeNode(destinationNode, roomLabelByNodeId);
  steps.push({
    id: "step-arrive",
    kind: "arrive",
    instruction: `Arrive at ${destLabel} (${destFloor?.block ?? "FCSIT"}, ${formatFloorLabel(destFloor)}).`,
    shortLabel: `Arrive · ${destLabel}`,
    floorId: destinationNode.floor_id,
    x: Number(destinationNode.x),
    y: Number(destinationNode.y),
    block: destFloor?.block ?? "FCSIT",
    floorName: formatFloorLabel(destFloor),
    distanceMeters: 0,
    landmark: destLabel,
  });

  const roundedTotalDistance = Math.round(totalDistanceMeters);
  const estimatedSeconds = Math.round(
    totalDistanceMeters / config.walkingSpeedMps + totalPenaltySeconds,
  );

  return {
    ok: true,
    route: {
      nodeIds,
      segments,
      steps,
      totalDistanceMeters: roundedTotalDistance,
      estimatedSeconds,
      estimatedLabel: formatWalkingTime(estimatedSeconds),
      floorChanges,
      floorsTraversed,
      usesStairs,
      usesLift,
      crossesBridge,
    },
  };
}
