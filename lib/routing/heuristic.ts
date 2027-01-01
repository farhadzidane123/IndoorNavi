import type { Node } from "ngraph.graph";
import type {
  NavigationFloor,
  NavigationNode,
  RoutingConfiguration,
} from "../../types/domain.ts";
import type { EdgeLinkData } from "./graph.ts";
import type { Graph } from "ngraph.graph";
import { getTransitionPenaltySeconds } from "./timing.ts";
import { isConnectionBlocked } from "./accessibility.ts";

// Bound main's geometric heuristic by same-floor edge costs and the cheapest
// outgoing floor transition. This remains consistent across coordinate frames.
export function createSafeHeuristic(
  graph: Graph<NavigationNode, EdgeLinkData>,
  floors: Map<string, NavigationFloor>,
  config: RoutingConfiguration,
  accessibleOnly: boolean,
) {
  let scale = 0.04;
  const exits = new Map<string, number>();
  graph.forEachLink((link) => {
    const a = graph.getNode(link.fromId)!.data,
      b = graph.getNode(link.toId)!.data;
    if (isConnectionBlocked(a, b, floors, accessibleOnly)) return;
    const cost =
      link.data.distance +
      getTransitionPenaltySeconds(a, b, floors, config).seconds *
        config.walkingSpeedMps;
    if (a.floor_id === b.floor_id) {
      const length = Math.hypot(a.x - b.x, a.y - b.y);
      if (length > 0) scale = Math.min(scale, cost / length);
    } else
      exits.set(a.floor_id, Math.min(exits.get(a.floor_id) ?? Infinity, cost));
  });
  return (from: Node<NavigationNode>, to: Node<NavigationNode>) =>
    from.data.floor_id !== to.data.floor_id
      ? 0
      : Math.min(
          Math.hypot(from.data.x - to.data.x, from.data.y - to.data.y) * scale,
          exits.get(from.data.floor_id) ?? Infinity,
        );
}
