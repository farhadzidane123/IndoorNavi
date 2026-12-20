import type { RoutingOptions } from "../../types/domain.ts";

// Initial estimates only, to be calibrated with measured faculty routes.
export const WALKING_SPEED_METERS_PER_SECOND = 1.3;
export const STAIRS_PENALTY_SECONDS = 20;
export const LIFT_PENALTY_SECONDS = 30;

export const DEFAULT_ROUTING_OPTIONS: Readonly<RoutingOptions> = Object.freeze({
  walkingSpeedMetersPerSecond: WALKING_SPEED_METERS_PER_SECOND,
  stairsPenaltySeconds: STAIRS_PENALTY_SECONDS,
  liftPenaltySeconds: LIFT_PENALTY_SECONDS,
});

export const STRAIGHT_ANGLE_THRESHOLD_DEGREES = 30;
export const U_TURN_ANGLE_THRESHOLD_DEGREES = 150;
