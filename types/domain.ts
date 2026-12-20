// Application routing contracts, not database row types. Distances are metres;
// coordinates are SVG units with x increasing right and y increasing down.
export const NAVIGATION_NODE_KINDS = [
  "room_door",
  "corridor",
  "junction",
  "stairs",
  "lift",
  "entrance",
  "block_connector",
  "qr_checkpoint",
] as const;

export type NavigationFloor = {
  id: string;
  block: string;
  level: number;
  name: string;
};

export type NavigationNode = {
  id: string;
  floorId: string;
  x: number;
  y: number;
  kind: (typeof NAVIGATION_NODE_KINDS)[number];
  landmarkLabel?: string | null;
};

export type NavigationEdge = {
  id: string;
  fromNodeId: string;
  toNodeId: string;
  distanceMeters: number;
  bidirectional?: boolean;
};

export type NavigationGraphData = {
  floors: readonly NavigationFloor[];
  nodes: readonly NavigationNode[];
  edges: readonly NavigationEdge[];
};

export type ResolvedNavigationNode = NavigationNode & {
  floor: NavigationFloor;
};

export type TraversalKind = "walk" | "stairs" | "lift" | "bridge";

export type RoutingOptions = {
  walkingSpeedMetersPerSecond: number;
  stairsPenaltySeconds: number;
  liftPenaltySeconds: number;
};

export type RouteLeg = {
  edgeId: string;
  fromNodeId: string;
  toNodeId: string;
  fromFloorId: string;
  toFloorId: string;
  kind: TraversalKind;
  distanceMeters: number;
  estimatedSeconds: number;
};

export type RouteFloorSegment = {
  floorId: string;
  points: { nodeId: string; x: number; y: number }[];
};

export type DirectionKind =
  TraversalKind | "turn_left" | "turn_right" | "turn_around" | "arrive";

export type DirectionStep = Omit<RouteLeg, "edgeId" | "kind"> & {
  kind: DirectionKind;
  instruction: string;
};

export type NavigationRoute = {
  nodeIds: string[];
  legs: RouteLeg[];
  segments: RouteFloorSegment[];
  totalDistanceMeters: number;
  estimatedWalkingSeconds: number;
  directions: DirectionStep[];
};

export type RouteResult =
  | { ok: true; route: NavigationRoute }
  | {
      ok: false;
      error: {
        code: "unknown_start" | "unknown_destination" | "no_route";
        message: string;
      };
    };
