import type { NavigationFloor, NavigationNode } from "../../types/domain.ts";

export function isConnectionBlocked(
  from: NavigationNode,
  to: NavigationNode,
  floors: Map<string, NavigationFloor>,
  accessibleOnly: boolean,
): boolean {
  if (!accessibleOnly) return false;
  if (
    from.floor_id !== to.floor_id &&
    (from.node_type === "stairs" || to.node_type === "stairs")
  )
    return true;
  const a = floors.get(from.floor_id),
    b = floors.get(to.floor_id);
  return !!(a && b && a.block !== b.block && a.level === 0 && b.level === 0);
}
