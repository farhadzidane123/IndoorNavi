import type {
  NavigationFloor,
  NavigationNode,
  RoutingConfiguration,
} from "../../types/domain.ts";
import { DEFAULT_ROUTING_CONFIGURATION } from "./constants.ts";
export function resolveRoutingConfiguration(
  overrides: Partial<RoutingConfiguration> = {},
): RoutingConfiguration {
  const config = { ...DEFAULT_ROUTING_CONFIGURATION, ...overrides };
  for (const [key, value] of Object.entries(config)) {
    if (
      !Number.isFinite(value) ||
      value < 0 ||
      (key === "walkingSpeedMps" && value === 0)
    )
      throw new RangeError("Invalid routing parameter: " + key);
  }
  return config;
}
export function formatWalkingTime(totalSeconds: number): string {
  const clamped = Math.max(0, Math.round(totalSeconds));
  if (clamped === 0) {
    return "0 min";
  }
  if (clamped < 60) {
    return "< 1 min";
  }
  const minutes = Math.ceil(clamped / 60);
  return `${minutes} min`;
}

export function getTransitionPenaltySeconds(
  fromNode: NavigationNode,
  toNode: NavigationNode,
  floorsById: Map<string, NavigationFloor>,
  config: RoutingConfiguration = DEFAULT_ROUTING_CONFIGURATION,
): { kind: "stairs" | "lift" | "bridge" | null; seconds: number } {
  const fromFloor = floorsById.get(fromNode.floor_id);
  const toFloor = floorsById.get(toNode.floor_id);

  if (
    fromFloor &&
    toFloor &&
    fromFloor.block !== toFloor.block &&
    (fromNode.node_type === "block_connector" ||
      toNode.node_type === "block_connector")
  ) {
    return { kind: "bridge", seconds: config.bridgePenaltySeconds };
  }

  if (fromNode.floor_id !== toNode.floor_id) {
    if (fromNode.node_type === "lift" || toNode.node_type === "lift") {
      return { kind: "lift", seconds: config.liftPenaltySeconds };
    }
    if (fromNode.node_type === "stairs" || toNode.node_type === "stairs") {
      return { kind: "stairs", seconds: config.stairsPenaltySeconds };
    }
    if (fromFloor && toFloor && fromFloor.block !== toFloor.block) {
      return { kind: "bridge", seconds: config.bridgePenaltySeconds };
    }
  }

  return { kind: null, seconds: 0 };
}
