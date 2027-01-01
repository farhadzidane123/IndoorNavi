import type { RoutingConfiguration } from "../../types/domain.ts";
export const WALKING_SPEED_MPS = 1.2;
export const STAIRS_PENALTY_SECONDS = 25;
export const LIFT_PENALTY_SECONDS = 35;
export const BRIDGE_PENALTY_SECONDS = 10;
export const DEFAULT_ROUTING_CONFIGURATION: Readonly<RoutingConfiguration> =
  Object.freeze({
    walkingSpeedMps: WALKING_SPEED_MPS,
    stairsPenaltySeconds: STAIRS_PENALTY_SECONDS,
    liftPenaltySeconds: LIFT_PENALTY_SECONDS,
    bridgePenaltySeconds: BRIDGE_PENALTY_SECONDS,
  });
