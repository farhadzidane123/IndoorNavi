import { z } from "zod";
import type { RoutingOptions, TraversalKind } from "../../types/domain.ts";
import { DEFAULT_ROUTING_OPTIONS } from "./constants.ts";

const routingOptionsSchema = z.strictObject({
  walkingSpeedMetersPerSecond: z.number().finite().positive(),
  stairsPenaltySeconds: z.number().finite().nonnegative(),
  liftPenaltySeconds: z.number().finite().nonnegative(),
});

export function resolveRoutingOptions(
  options: Partial<RoutingOptions> = {},
): RoutingOptions {
  return routingOptionsSchema.parse({ ...DEFAULT_ROUTING_OPTIONS, ...options });
}

export function estimateTraversalSeconds(
  distanceMeters: number,
  kind: TraversalKind,
  options: RoutingOptions = DEFAULT_ROUTING_OPTIONS,
): number {
  if (!Number.isFinite(distanceMeters) || distanceMeters < 0) {
    throw new RangeError("Traversal distance must be finite and nonnegative.");
  }
  const settings = resolveRoutingOptions(options);
  const penalty =
    kind === "stairs"
      ? settings.stairsPenaltySeconds
      : kind === "lift"
        ? settings.liftPenaltySeconds
        : 0;
  const seconds =
    distanceMeters / settings.walkingSpeedMetersPerSecond + penalty;
  if (!Number.isFinite(seconds)) {
    throw new RangeError("Traversal time exceeds the supported numeric range.");
  }
  return seconds;
}
