export type RoutingConfiguration = {
  walkingSpeedMps: number;
  stairsPenaltySeconds: number;
  liftPenaltySeconds: number;
  bridgePenaltySeconds: number;
};
export type NodeType =
  | "room_door"
  | "corridor"
  | "junction"
  | "stairs"
  | "lift"
  | "entrance"
  | "block_connector"
  | "qr_checkpoint";

export type NavigationFloor = {
  id: string;
  block: string;
  level: number;
  name: string | null;
  svg_path: string;
  svg_width: number | null;
  svg_height: number | null;
};

export type NavigationNode = {
  id: string;
  floor_id: string;
  x: number;
  y: number;
  node_type: NodeType;
  landmark_label: string | null;
};

export type NavigationEdge = {
  id: string;
  from_node_id: string;
  to_node_id: string;
  distance: number;
  is_bidirectional: boolean;
};

export type QrCheckpointRecord = {
  id: string;
  code: string;
  node_id: string;
  label: string | null;
};

export type NavigationRoom = {
  id: string;
  code: string;
  name: string | null;
  name_ms: string | null;
  name_en: string | null;
  block: string;
  floor_id: string;
  room_type: string;
  is_bookable?: boolean;
  is_blocked?: boolean;
  block_reason?: string | null;
  graph_node_id: string | null;
  svg_element_id: string | null;
  floor: {
    id: string;
    block: string;
    level: number;
    name: string | null;
  } | null;
};

export type NavigationGraphData = {
  floors: NavigationFloor[];
  nodes: NavigationNode[];
  edges: NavigationEdge[];
  rooms?: Pick<NavigationRoom, "code" | "name_ms" | "name" | "graph_node_id">[];
};

export type RoutingOptions = {
  accessibleOnly?: boolean;
  configuration?: Partial<RoutingConfiguration>;
  validationMode?: "strict" | "tolerant";
};

export type RouteFloorSegment = {
  floorId: string;
  block: string;
  level: number;
  floorName: string;
  nodeIds: string[];
  points: Array<{ x: number; y: number }>;
};

export type DirectionStepKind =
  "start" | "walk" | "stairs" | "lift" | "bridge" | "arrive";

export type DirectionStep = {
  id: string;
  kind: DirectionStepKind;
  instruction: string;
  shortLabel?: string;
  floorId: string;
  x: number;
  y: number;
  toFloorId?: string;
  toBlock?: string;
  toFloorName?: string;
  block: string;
  floorName: string;
  distanceMeters: number;
  landmark?: string;
};

export type ComputedRoute = {
  nodeIds: string[];
  segments: RouteFloorSegment[];
  steps: DirectionStep[];
  totalDistanceMeters: number;
  estimatedSeconds: number;
  estimatedLabel: string;
  floorChanges: number;
  floorsTraversed: Array<{
    floorId: string;
    block: string;
    level: number;
    name: string;
  }>;
  usesStairs: boolean;
  usesLift: boolean;
  crossesBridge: boolean;
};

export type RankedEntranceOption = {
  nodeId: string;
  label: string;
  block: string;
  floorName: string;
  estimatedSeconds: number;
  estimatedLabel: string;
  totalDistanceMeters: number;
  floorChanges: number;
  usesLift: boolean;
  crossesBridge: boolean;
};

export type RouteComputationResult =
  | {
      ok: true;
      route: ComputedRoute;
    }
  | {
      ok: false;
      reason: "missing_start" | "missing_destination" | "no_path";
      message: string;
    };
