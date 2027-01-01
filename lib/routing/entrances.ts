import type {
  NavigationGraphData,
  RoutingOptions,
  RankedEntranceOption,
} from "../../types/domain.ts";
import { createRoutePlanner } from "./route.ts";
import { formatFloorLabel } from "./directions.ts";
export function rankFacultyEntrances(
  data: NavigationGraphData,
  destinationNodeId: string,
  options: RoutingOptions = {},
): RankedEntranceOption[] {
  const planner = createRoutePlanner(data, options);
  if (!planner.isValid) return [];
  const floorsById = new Map(data.floors.map((floor) => [floor.id, floor]));
  const entranceNodes = data.nodes.filter((node) => {
    if (node.node_type === "entrance") {
      return true;
    }
    if (node.node_type === "block_connector") {
      const floor = floorsById.get(node.floor_id);
      return (floor?.level ?? 0) === 0;
    }
    return false;
  });

  const ranked: RankedEntranceOption[] = [];

  for (const entrance of entranceNodes) {
    const result = planner.findRoute(entrance.id, destinationNodeId);
    if (!result.ok) {
      continue;
    }
    const floor = floorsById.get(entrance.floor_id);
    ranked.push({
      nodeId: entrance.id,
      label: entrance.landmark_label?.trim() || "Faculty Entrance",
      block: floor?.block ?? "FCSIT",
      floorName: formatFloorLabel(floor),
      estimatedSeconds: result.route.estimatedSeconds,
      estimatedLabel: result.route.estimatedLabel,
      totalDistanceMeters: result.route.totalDistanceMeters,
      floorChanges: result.route.floorChanges,
      usesLift: result.route.usesLift,
      crossesBridge: result.route.crossesBridge,
    });
  }

  return ranked.sort(
    (a, b) =>
      a.estimatedSeconds - b.estimatedSeconds ||
      a.totalDistanceMeters - b.totalDistanceMeters,
  );
}
