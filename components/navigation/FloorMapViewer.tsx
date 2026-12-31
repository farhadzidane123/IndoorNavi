"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  TransformComponent,
  TransformWrapper,
  type ReactZoomPanPinchRef,
} from "react-zoom-pan-pinch";
import type {
  ComputedRoute,
  DirectionStep,
  NavigationEdge,
  NavigationFloor,
  NavigationNode,
  NavigationRoom,
  QrCheckpointRecord,
} from "@/lib/routing/engine";

const svgInnerCache = new Map<string, string>();

function extractSvgInner(rawSvg: string): string {
  const withoutScripts = rawSvg.replace(/<script[\s\S]*?<\/script>/gi, "");
  const openTagEnd = withoutScripts.indexOf(">");
  const closeTagStart = withoutScripts.lastIndexOf("</svg>");
  if (openTagEnd === -1 || closeTagStart === -1 || closeTagStart <= openTagEnd) {
    return "";
  }
  return withoutScripts.slice(openTagEnd + 1, closeTagStart);
}

type FloorMapViewerProps = {
  floors: NavigationFloor[];
  rooms: NavigationRoom[];
  nodes: NavigationNode[];
  edges?: NavigationEdge[];
  checkpoints?: QrCheckpointRecord[];
  activeFloorId: string;
  onSelectFloor: (floorId: string) => void;
  route?: ComputedRoute | null;
  activeStep?: DirectionStep | null;
  activeStepIndex?: number | null;
  startNodeId?: string | null;
  startRoomCode?: string | null;
  destRoomCode?: string | null;
  selectedRoomCode?: string | null;
  onSelectRoom?: (room: NavigationRoom | null) => void;
  onSetStartRoom?: (roomCode: string) => void;
  onSetDestRoom?: (roomCode: string) => void;
  showGraphOverlay?: boolean;
  highlightNodeId?: string | null;
  onSelectNode?: (node: NavigationNode) => void;
  compact?: boolean;
};

function nodeTypeColor(type: NavigationNode["node_type"]): string {
  switch (type) {
    case "entrance":
      return "#2dd4bf";
    case "block_connector":
      return "#c084fc";
    case "lift":
      return "#818cf8";
    case "stairs":
      return "#fbbf24";
    case "room_door":
      return "#38bdf8";
    case "qr_checkpoint":
      return "#f472b6";
    default:
      return "#94a3b8";
  }
}

export function FloorMapViewer({
  floors,
  rooms,
  nodes,
  edges = [],
  checkpoints = [],
  activeFloorId,
  onSelectFloor,
  route = null,
  activeStep = null,
  activeStepIndex = null,
  startNodeId = null,
  startRoomCode = null,
  destRoomCode = null,
  selectedRoomCode = null,
  onSelectRoom,
  onSetStartRoom,
  onSetDestRoom,
  showGraphOverlay = false,
  highlightNodeId = null,
  onSelectNode,
  compact = false,
}: FloorMapViewerProps) {
  const transformRef = useRef<ReactZoomPanPinchRef | null>(null);
  const svgContainerRef = useRef<SVGGElement | null>(null);

  const [svgMarkupByPath, setSvgMarkupByPath] = useState<Record<string, string>>(
    () => Object.fromEntries(svgInnerCache.entries()),
  );
  const [svgError, setSvgError] = useState<string | null>(null);
  const [showQrPins, setShowQrPins] = useState(true);

  const activeFloor = useMemo(
    () => floors.find((f) => f.id === activeFloorId) ?? floors[0] ?? null,
    [activeFloorId, floors],
  );

  const roomsByCode = useMemo(
    () => new Map(rooms.map((r) => [r.code.toUpperCase(), r])),
    [rooms],
  );

  const nodesById = useMemo(
    () => new Map(nodes.map((n) => [n.id, n])),
    [nodes],
  );

  const floorsByBlock = useMemo(() => {
    const groups = new Map<string, NavigationFloor[]>();
    for (const floor of floors) {
      const list = groups.get(floor.block) ?? [];
      list.push(floor);
      groups.set(floor.block, list);
    }
    return [...groups.entries()];
  }, [floors]);

  const routeFloorIds = useMemo(
    () => new Set(route?.floorsTraversed.map((f) => f.floorId) ?? []),
    [route],
  );

  // Load SVG markup for active floor and cache it
  useEffect(() => {
    const svgPath = activeFloor?.svg_path;
    if (!svgPath) return;
    if (svgInnerCache.has(svgPath)) {
      return;
    }

    let cancelled = false;
    fetch(svgPath)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.text();
      })
      .then((text) => {
        const inner = extractSvgInner(text);
        svgInnerCache.set(svgPath, inner);
        if (!cancelled) {
          setSvgError(null);
          setSvgMarkupByPath((prev) => ({ ...prev, [svgPath]: inner }));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSvgError(`Floor map graphic (${svgPath}) could not be loaded.`);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeFloor?.svg_path]);

  const currentSvgInner = activeFloor?.svg_path
    ? svgMarkupByPath[activeFloor.svg_path] ?? ""
    : "";

  // Apply interactive data-room-state attributes directly to inline SVG room polygons
  useEffect(() => {
    const host = svgContainerRef.current;
    if (!host) return;
    const roomGroups = host.querySelectorAll<SVGGElement>("[data-room-code]");
    const normStart = startRoomCode?.toUpperCase() ?? null;
    const normDest = destRoomCode?.toUpperCase() ?? null;
    const normSelected = selectedRoomCode?.toUpperCase() ?? null;

    roomGroups.forEach((group) => {
      const code = (group.getAttribute("data-room-code") ?? "").toUpperCase();
      const room = roomsByCode.get(code);
      if (room?.is_blocked) {
        group.setAttribute("data-room-blocked", "true");
      } else {
        group.removeAttribute("data-room-blocked");
      }

      if (normDest && code === normDest) {
        group.setAttribute("data-room-state", "destination");
      } else if (normStart && code === normStart) {
        group.setAttribute("data-room-state", "start");
      } else if (normSelected && code === normSelected) {
        group.setAttribute("data-room-state", "selected");
      } else {
        group.removeAttribute("data-room-state");
      }
    });
  }, [
    currentSvgInner,
    destRoomCode,
    roomsByCode,
    selectedRoomCode,
    startRoomCode,
  ]);

  // Reset zoom cleanly when switching floor (unless focusing an active step)
  const fitActiveStep = useCallback(() => {
    const api = transformRef.current;
    if (!api) return;
    const beaconEl = document.getElementById("fin-active-step-beacon");
    if (beaconEl) {
      void api.zoomToElement(beaconEl, 2.2, 420, "easeOutCubic");
    }
  }, []);

  const fitFullRoute = useCallback(() => {
    const api = transformRef.current;
    if (!api) return;
    const routeEl = document.getElementById("fin-route-segment-bounds");
    if (routeEl) {
      void api.zoomToElement(routeEl, { maxScale: 2.2 }, 420, "easeOutCubic");
    } else {
      void api.resetTransform(320, "easeOutCubic");
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (activeStep && activeStep.floorId === activeFloor?.id) {
        fitActiveStep();
      } else if (transformRef.current) {
        void transformRef.current.resetTransform(260, "easeOutCubic");
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [activeFloor?.id, activeStep, fitActiveStep]);

  // Route segments on the active floor
  const floorSegments = useMemo(() => {
    if (!route || !activeFloor) return [];
    return route.segments.filter((seg) => seg.floorId === activeFloor.id);
  }, [activeFloor, route]);

  // Transition badges (stairs / lift / bridge) on the active floor
  const floorTransitions = useMemo(() => {
    if (!route || !activeFloor) return [];
    return route.steps.filter(
      (step) =>
        step.floorId === activeFloor.id &&
        (step.kind === "stairs" ||
          step.kind === "lift" ||
          step.kind === "bridge") &&
        step.toFloorId,
    );
  }, [activeFloor, route]);

  // Start & Destination pins on the active floor
  const startNodeOnFloor = useMemo(() => {
    if (!activeFloor) return null;
    const id = route?.nodeIds[0] ?? startNodeId;
    if (!id) return null;
    const node = nodesById.get(id);
    return node && node.floor_id === activeFloor.id ? node : null;
  }, [activeFloor, nodesById, route, startNodeId]);

  const destNodeOnFloor = useMemo(() => {
    if (!activeFloor) return null;
    if (route && route.nodeIds.length > 0) {
      const node = nodesById.get(route.nodeIds[route.nodeIds.length - 1]!);
      return node && node.floor_id === activeFloor.id ? node : null;
    }
    if (destRoomCode) {
      const room = roomsByCode.get(destRoomCode.toUpperCase());
      if (room?.graph_node_id) {
        const node = nodesById.get(room.graph_node_id);
        return node && node.floor_id === activeFloor.id ? node : null;
      }
    }
    return null;
  }, [activeFloor, destRoomCode, nodesById, roomsByCode, route]);

  // Checkpoints on the active floor
  const floorCheckpoints = useMemo(() => {
    if (!activeFloor) return [];
    return checkpoints
      .map((cp) => {
        const node = nodesById.get(cp.node_id);
        return node && node.floor_id === activeFloor.id ? { cp, node } : null;
      })
      .filter((item): item is { cp: QrCheckpointRecord; node: NavigationNode } =>
        Boolean(item),
      );
  }, [activeFloor, checkpoints, nodesById]);

  // Debug / Admin graph overlay for this floor
  const floorNodes = useMemo(
    () =>
      activeFloor ? nodes.filter((n) => n.floor_id === activeFloor.id) : [],
    [activeFloor, nodes],
  );

  const floorEdges = useMemo(() => {
    if (!showGraphOverlay || !activeFloor) return [];
    const ids = new Set(floorNodes.map((n) => n.id));
    return edges.filter(
      (e) => ids.has(e.from_node_id) && ids.has(e.to_node_id),
    );
  }, [activeFloor, edges, floorNodes, showGraphOverlay]);

  const selectedRoom = useMemo(() => {
    if (!selectedRoomCode) return null;
    return roomsByCode.get(selectedRoomCode.toUpperCase()) ?? null;
  }, [roomsByCode, selectedRoomCode]);

  const handleSvgClick = (event: React.MouseEvent<SVGSVGElement>) => {
    if (!onSelectRoom) return;
    const target = event.target as Element | null;
    const roomGroup = target?.closest?.("[data-room-code]");
    if (!roomGroup) return;
    const code = roomGroup.getAttribute("data-room-code");
    if (!code) return;
    const room = roomsByCode.get(code.toUpperCase()) ?? null;
    if (room) {
      onSelectRoom(room);
    }
  };

  if (!activeFloor) {
    return (
      <div className="flex min-h-72 items-center justify-center rounded-2xl border border-white/10 bg-[#110e1c] p-6 text-sm text-slate-400">
        No floors available.
      </div>
    );
  }

  const viewWidth = activeFloor.svg_width ?? 900;
  const viewHeight = activeFloor.svg_height ?? 700;

  return (
    <div className="space-y-4">
      {/* Floor Selector Tabs grouped by Block */}
      <div className="flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-3">
            {floorsByBlock.map(([block, blockFloors]) => (
              <div
                className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-white/10 bg-[#100d19] p-1"
                key={block}
              >
                <span className="px-2 text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                  {block}
                </span>
                {blockFloors.map((floor) => {
                  const isActive = floor.id === activeFloor.id;
                  const onRoute = routeFloorIds.has(floor.id);
                  return (
                    <button
                      aria-pressed={isActive}
                      className={
                        isActive
                          ? "fin-btn-primary inline-flex min-h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-white"
                          : "inline-flex min-h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-slate-300 transition hover:bg-white/10 hover:text-white"
                      }
                      key={floor.id}
                      onClick={() => onSelectFloor(floor.id)}
                      type="button"
                    >
                      <span>{floor.name ?? `Level ${floor.level}`}</span>
                      {onRoute ? (
                        <span
                          aria-label="Part of active route"
                          className="h-1.5 w-1.5 rounded-full bg-rose-400 shadow-[0_0_6px_rgba(251,113,133,0.9)]"
                        />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>

          {!compact && checkpoints.length > 0 ? (
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-300">
              <input
                checked={showQrPins}
                className="h-3.5 w-3.5 rounded accent-violet-500"
                onChange={(event) => setShowQrPins(event.target.checked)}
                type="checkbox"
              />
              Show QR anchors
            </label>
          ) : null}
        </div>

        {/* Multi-floor Route Sequence Stepper */}
        {route && route.segments.length > 1 ? (
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-violet-400/20 bg-violet-500/10 px-3 py-2 text-xs">
            <span className="font-semibold text-violet-200">Route floors:</span>
            {route.segments.map((segment, index) => {
              const isCurrent = segment.floorId === activeFloor.id;
              return (
                <div
                  className="inline-flex items-center gap-1.5"
                  key={`${segment.floorId}-${index}`}
                >
                  {index > 0 ? (
                    <span aria-hidden="true" className="text-violet-400">
                      →
                    </span>
                  ) : null}
                  <button
                    className={
                      isCurrent
                        ? "rounded-lg bg-violet-600 px-2.5 py-1 font-semibold text-white shadow-sm"
                        : "rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 font-medium text-slate-200 hover:bg-white/15"
                    }
                    onClick={() => onSelectFloor(segment.floorId)}
                    type="button"
                  >
                    {index + 1}. {segment.block} · {segment.floorName}
                  </button>
                </div>
              );
            })}
          </div>
        ) : null}
      </div>

      {/* Interactive Pan/Zoom Map Canvas */}
      <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-[#0f0c1a] shadow-inner">
        {svgError ? (
          <div className="flex min-h-80 items-center justify-center p-6 text-center text-sm text-rose-200">
            {svgError}
          </div>
        ) : (
          <TransformWrapper
            centerOnInit
            initialScale={1}
            maxScale={4.5}
            minScale={0.6}
            ref={transformRef}
            wheel={{ step: 0.15 }}
          >
            {({ zoomIn, zoomOut, resetTransform }) => (
              <>
                {/* Floating Map Controls */}
                <div className="absolute top-3 left-3 z-10 flex flex-wrap items-center gap-1.5 rounded-xl border border-white/15 bg-[#141022]/90 p-1.5 backdrop-blur-md">
                  <button
                    aria-label="Zoom in"
                    className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/5 text-base font-bold text-white hover:bg-white/15"
                    onClick={() => void zoomIn(0.45)}
                    type="button"
                  >
                    +
                  </button>
                  <button
                    aria-label="Zoom out"
                    className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/5 text-base font-bold text-white hover:bg-white/15"
                    onClick={() => void zoomOut(0.45)}
                    type="button"
                  >
                    −
                  </button>
                  <button
                    className="min-h-8 rounded-lg bg-white/5 px-2.5 text-xs font-semibold text-slate-200 hover:bg-white/15"
                    onClick={() => void resetTransform(280, "easeOutCubic")}
                    type="button"
                  >
                    Reset
                  </button>
                  {floorSegments.length > 0 ? (
                    <button
                      className="min-h-8 rounded-lg bg-violet-600/85 px-2.5 text-xs font-semibold text-white hover:bg-violet-500"
                      onClick={fitFullRoute}
                      type="button"
                    >
                      Fit route
                    </button>
                  ) : null}
                </div>

                {/* Floor Badge */}
                <div className="pointer-events-none absolute bottom-3 left-3 z-10 rounded-xl border border-white/15 bg-[#141022]/90 px-3 py-1.5 text-xs font-semibold text-slate-200 backdrop-blur-md">
                  {activeFloor.block} · {activeFloor.name ?? `Level ${activeFloor.level}`}
                </div>

                <TransformComponent
                  contentStyle={{
                    width: "100%",
                    height: "100%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                  wrapperStyle={{
                    width: "100%",
                    height: compact ? "380px" : "500px",
                  }}
                >
                  <svg
                    aria-label={`${activeFloor.block} ${activeFloor.name ?? ""} interactive floor map`}
                    className="fin-floor-svg h-full w-full max-h-full max-w-full select-none"
                    onClick={handleSvgClick}
                    role="img"
                    viewBox={`0 0 ${viewWidth} ${viewHeight}`}
                  >
                    {/* Base Floor SVG Layer */}
                    <g
                      dangerouslySetInnerHTML={{ __html: currentSvgInner }}
                      ref={svgContainerRef}
                    />

                    {/* Admin / Debug Graph Layer */}
                    {showGraphOverlay ? (
                      <g id="layer-admin-graph">
                        {floorEdges.map((edge) => {
                          const from = nodesById.get(edge.from_node_id);
                          const to = nodesById.get(edge.to_node_id);
                          if (!from || !to) return null;
                          return (
                            <line
                              key={edge.id}
                              stroke="#38bdf8"
                              strokeOpacity="0.65"
                              strokeWidth="2.5"
                              x1={from.x}
                              x2={to.x}
                              y1={from.y}
                              y2={to.y}
                            />
                          );
                        })}
                        {floorNodes.map((node) => {
                          const isHighlighted = highlightNodeId === node.id;
                          const color = nodeTypeColor(node.node_type);
                          return (
                            <g
                              className={onSelectNode ? "cursor-pointer" : ""}
                              key={node.id}
                              onClick={(e) => {
                                if (!onSelectNode) return;
                                e.stopPropagation();
                                onSelectNode(node);
                              }}
                            >
                              {isHighlighted ? (
                                <circle
                                  className="fin-beacon-pulse"
                                  cx={node.x}
                                  cy={node.y}
                                  fill="none"
                                  r={12}
                                  stroke="#ffffff"
                                  strokeWidth="2.5"
                                />
                              ) : null}
                              <circle
                                cx={node.x}
                                cy={node.y}
                                fill={color}
                                r={isHighlighted ? 8 : 5.5}
                                stroke="#0f0c1a"
                                strokeWidth="1.8"
                              >
                                <title>
                                  {node.landmark_label ?? node.node_type} (
                                  {node.node_type})
                                </title>
                              </circle>
                            </g>
                          );
                        })}
                      </g>
                    ) : null}

                    {/* QR Checkpoint Pins */}
                    {showQrPins && floorCheckpoints.length > 0 ? (
                      <g id="layer-qr-anchors">
                        {floorCheckpoints.map(({ cp, node }) => (
                          <g key={cp.id} transform={`translate(${node.x}, ${node.y})`}>
                            <rect
                              fill="#ec4899"
                              height="12"
                              rx="3"
                              stroke="#fdf2f8"
                              strokeWidth="1.5"
                              width="12"
                              x="-6"
                              y="-6"
                            />
                            <text
                              fill="#fdf2f8"
                              fontFamily="ui-monospace, monospace"
                              fontSize="6.5"
                              fontWeight="800"
                              pointerEvents="none"
                              textAnchor="middle"
                              y="2.3"
                            >
                              QR
                            </text>
                            <title>
                              {cp.code} — {cp.label ?? "QR checkpoint"}
                            </title>
                          </g>
                        ))}
                      </g>
                    ) : null}

                    {/* Active Route Polyline Overlay */}
                    {floorSegments.length > 0 ? (
                      <g id="fin-route-segment-bounds">
                        {floorSegments.map((segment, idx) => {
                          const pointsAttr = segment.points
                            .map((pt) => `${pt.x},${pt.y}`)
                            .join(" ");
                          return (
                            <g key={`${segment.floorId}-seg-${idx}`}>
                              <polyline
                                fill="none"
                                points={pointsAttr}
                                stroke="#0f0c1a"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeOpacity="0.8"
                                strokeWidth="12"
                              />
                              <polyline
                                fill="none"
                                points={pointsAttr}
                                stroke="#fda4af"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeOpacity="0.45"
                                strokeWidth="8"
                              />
                              <polyline
                                className="fin-route-dash"
                                fill="none"
                                points={pointsAttr}
                                stroke="#f43f5e"
                                strokeDasharray="10 8"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth="4.5"
                              />
                            </g>
                          );
                        })}
                      </g>
                    ) : null}

                    {/* Clickable Floor Transition Badges (Stairs / Lift / Bridge) */}
                    {floorTransitions.map((step) => {
                      const badgeColor =
                        step.kind === "bridge"
                          ? "#a855f7"
                          : step.kind === "lift"
                            ? "#6366f1"
                            : "#f59e0b";
                      const badgeText =
                        step.kind === "bridge"
                          ? `Bridge → ${step.toBlock ?? ""}`
                          : step.kind === "lift"
                            ? `Lift → ${step.toFloorName ?? ""}`
                            : `Stairs → ${step.toFloorName ?? ""}`;

                      return (
                        <g
                          className="cursor-pointer"
                          key={step.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (step.toFloorId) {
                              onSelectFloor(step.toFloorId);
                            }
                          }}
                          transform={`translate(${step.x}, ${step.y})`}
                        >
                          <circle
                            cx="0"
                            cy="0"
                            fill={badgeColor}
                            r="10"
                            stroke="#ffffff"
                            strokeWidth="2.5"
                          />
                          <rect
                            fill="#141022"
                            fillOpacity="0.95"
                            height="22"
                            rx="11"
                            stroke={badgeColor}
                            strokeWidth="1.6"
                            width={Math.max(88, badgeText.length * 6.2 + 16)}
                            x={-Math.max(88, badgeText.length * 6.2 + 16) / 2}
                            y="-36"
                          />
                          <text
                            fill="#f8fafc"
                            fontFamily="ui-sans-serif, system-ui, sans-serif"
                            fontSize="10"
                            fontWeight="700"
                            pointerEvents="none"
                            textAnchor="middle"
                            y="-21.5"
                          >
                            {badgeText}
                          </text>
                        </g>
                      );
                    })}

                    {/* START Pin */}
                    {startNodeOnFloor ? (
                      <g
                        transform={`translate(${startNodeOnFloor.x}, ${startNodeOnFloor.y})`}
                      >
                        <circle
                          cx="0"
                          cy="0"
                          fill="#14b8a6"
                          r="9"
                          stroke="#ffffff"
                          strokeWidth="2.5"
                        />
                        <rect
                          fill="#0f766e"
                          height="18"
                          rx="9"
                          stroke="#99f6e4"
                          strokeWidth="1.2"
                          width="48"
                          x="-24"
                          y="-30"
                        />
                        <text
                          fill="#ffffff"
                          fontFamily="ui-sans-serif, system-ui, sans-serif"
                          fontSize="9"
                          fontWeight="800"
                          pointerEvents="none"
                          textAnchor="middle"
                          y="-18"
                        >
                          START
                        </text>
                      </g>
                    ) : null}

                    {/* DESTINATION Pin */}
                    {destNodeOnFloor ? (
                      <g
                        transform={`translate(${destNodeOnFloor.x}, ${destNodeOnFloor.y})`}
                      >
                        <circle
                          cx="0"
                          cy="0"
                          fill="#f43f5e"
                          r="9.5"
                          stroke="#ffffff"
                          strokeWidth="2.5"
                        />
                        <rect
                          fill="#be123c"
                          height="18"
                          rx="9"
                          stroke="#fecdd3"
                          strokeWidth="1.2"
                          width="44"
                          x="-22"
                          y="14"
                        />
                        <text
                          fill="#ffffff"
                          fontFamily="ui-sans-serif, system-ui, sans-serif"
                          fontSize="9"
                          fontWeight="800"
                          pointerEvents="none"
                          textAnchor="middle"
                          y="26"
                        >
                          DEST
                        </text>
                      </g>
                    ) : null}

                    {/* Pulsing Active Step Beacon */}
                    {activeStep && activeStep.floorId === activeFloor.id ? (
                      <g
                        id="fin-active-step-beacon"
                        transform={`translate(${activeStep.x}, ${activeStep.y})`}
                      >
                        <circle
                          className="fin-beacon-pulse"
                          cx="0"
                          cy="0"
                          fill="none"
                          r="13"
                          stroke="#38bdf8"
                          strokeWidth="3"
                        />
                        <circle
                          cx="0"
                          cy="0"
                          fill="#0ea5e9"
                          r="8.5"
                          stroke="#ffffff"
                          strokeWidth="2.5"
                        />
                        {activeStepIndex !== null ? (
                          <g transform="translate(0, -34)">
                            <rect
                              fill="#0c4a6e"
                              fillOpacity="0.96"
                              height="22"
                              rx="11"
                              stroke="#7dd3fc"
                              strokeWidth="1.4"
                              width={Math.min(
                                240,
                                Math.max(
                                  90,
                                  (`Step ${activeStepIndex + 1} · ${activeStep.shortLabel ?? activeStep.kind}`)
                                    .length *
                                    5.8 +
                                    18,
                                ),
                              )}
                              x={
                                -Math.min(
                                  240,
                                  Math.max(
                                    90,
                                    (`Step ${activeStepIndex + 1} · ${activeStep.shortLabel ?? activeStep.kind}`)
                                      .length *
                                      5.8 +
                                      18,
                                  ),
                                ) / 2
                              }
                              y="-11"
                            />
                            <text
                              fill="#f0f9ff"
                              fontFamily="ui-sans-serif, system-ui, sans-serif"
                              fontSize="9.5"
                              fontWeight="700"
                              pointerEvents="none"
                              textAnchor="middle"
                              y="3"
                            >
                              {`Step ${activeStepIndex + 1} · ${activeStep.shortLabel ?? activeStep.kind}`.slice(
                                0,
                                36,
                              )}
                            </text>
                          </g>
                        ) : null}
                      </g>
                    ) : null}
                  </svg>
                </TransformComponent>
              </>
            )}
          </TransformWrapper>
        )}
      </div>

      {/* Compact Map Legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm border border-blue-400 bg-[#1e3a5f]" />
          Lab
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm border border-amber-400 bg-[#4a2e19]" />
          Lecture / Tutorial
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm border border-emerald-400 bg-[#16423c]" />
          Lounge / Common
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm border border-amber-400 bg-[#78350f]" />
          Stairs &amp; Handrails
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm border border-purple-400 bg-[#3b1d6e]" />
          Bridge &amp; Railings
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-teal-400" />
          Start
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
          Destination / Route
        </span>
        {showQrPins ? (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-pink-500" />
            QR Checkpoint
          </span>
        ) : null}
      </div>

      {/* Selected Room Quick Action Card (from clicking a room polygon on the map) */}
      {selectedRoom && (onSetStartRoom || onSetDestRoom) ? (
        <div className="rounded-2xl border border-violet-400/35 bg-[#1b1630] p-4 shadow-lg">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm font-bold text-violet-300">
                  {selectedRoom.code}
                </span>
                <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-medium text-slate-200">
                  {selectedRoom.room_type}
                </span>
                {selectedRoom.is_blocked ? (
                  <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
                    Blocked
                  </span>
                ) : null}
              </div>
              <p className="mt-1 text-sm font-semibold text-white">
                {selectedRoom.name_ms ?? selectedRoom.name ?? selectedRoom.code}
              </p>
              {selectedRoom.name_en ? (
                <p className="text-xs text-slate-400">{selectedRoom.name_en}</p>
              ) : null}
            </div>

            {onSelectRoom ? (
              <button
                aria-label="Close selected room card"
                className="rounded-lg border border-white/15 px-2.5 py-1 text-xs text-slate-300 hover:bg-white/10 hover:text-white"
                onClick={() => onSelectRoom(null)}
                type="button"
              >
                ×
              </button>
            ) : null}
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            {onSetDestRoom ? (
              <button
                className="fin-btn-primary min-h-9 rounded-xl px-3.5 text-xs font-semibold text-white"
                onClick={() => onSetDestRoom(selectedRoom.code)}
                type="button"
              >
                Directions to here
              </button>
            ) : null}
            {onSetStartRoom ? (
              <button
                className="min-h-9 rounded-xl border border-teal-400/35 bg-teal-500/15 px-3.5 text-xs font-semibold text-teal-100 hover:bg-teal-500/25"
                onClick={() => onSetStartRoom(selectedRoom.code)}
                type="button"
              >
                Set as start
              </button>
            ) : null}
            <Link
              className="inline-flex min-h-9 items-center rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-semibold text-slate-200 hover:bg-white/15"
              href={`/rooms/${encodeURIComponent(selectedRoom.code)}`}
            >
              Details &amp; timetable
            </Link>
            {selectedRoom.is_bookable && !selectedRoom.is_blocked ? (
              <Link
                className="inline-flex min-h-9 items-center rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-semibold text-slate-200 hover:bg-white/15"
                href={`/bookings?room=${encodeURIComponent(selectedRoom.code)}`}
              >
                Book slot
              </Link>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
