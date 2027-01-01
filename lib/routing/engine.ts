// Stable application entry point; specialized modules own routing calculations.
import type {
  NavigationGraphData,
  RoutingOptions,
  RouteComputationResult,
} from "../../types/domain.ts";
import { createRoutePlanner } from "./route.ts";
export type * from "../../types/domain.ts";
export * from "./constants.ts";
export { buildNavigationGraph } from "./graph.ts";
export { createRoutePlanner } from "./route.ts";
export { rankFacultyEntrances } from "./entrances.ts";
export { formatWalkingTime } from "./timing.ts";
export function computeRoute(
  data: NavigationGraphData,
  start: string,
  destination: string,
  options: RoutingOptions = {},
): RouteComputationResult {
  return createRoutePlanner(data, options).findRoute(start, destination);
}
