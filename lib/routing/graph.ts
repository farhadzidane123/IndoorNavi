import createGraph, { type Graph } from "ngraph.graph";
import type { NavigationNode, NavigationEdge } from "../../types/domain.ts";
export type EdgeLinkData = { id: string; distance: number };
export function buildNavigationGraph(
  nodes: NavigationNode[],
  edges: NavigationEdge[],
): Graph<NavigationNode, EdgeLinkData> {
  const graph = createGraph<NavigationNode, EdgeLinkData>();
  const nodeIds = new Set<string>();

  for (const node of nodes) {
    if (
      nodeIds.has(node.id) ||
      !node.id ||
      !Number.isFinite(node.x) ||
      !Number.isFinite(node.y)
    )
      throw new Error("Invalid or duplicate node");
    graph.addNode(node.id, node);
    nodeIds.add(node.id);
  }

  for (const edge of edges) {
    if (!nodeIds.has(edge.from_node_id) || !nodeIds.has(edge.to_node_id)) {
      throw new Error("Unknown edge endpoint");
    }

    if (!Number.isFinite(edge.distance) || edge.distance < 0)
      throw new RangeError("Invalid edge distance");
    if (
      edge.from_node_id === edge.to_node_id ||
      graph.getLink(edge.from_node_id, edge.to_node_id) ||
      (edge.is_bidirectional &&
        graph.getLink(edge.to_node_id, edge.from_node_id))
    )
      throw new Error("Ambiguous edge connection");
    const distance = edge.distance;
    graph.addLink(edge.from_node_id, edge.to_node_id, {
      id: edge.id,
      distance,
    });

    if (edge.is_bidirectional) {
      graph.addLink(edge.to_node_id, edge.from_node_id, {
        id: edge.id,
        distance,
      });
    }
  }

  return graph;
}
