"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { DirectionsList } from "@/components/navigation/DirectionsList";
import { FloorMapViewer } from "@/components/navigation/FloorMapViewer";
import { QrScannerModal } from "@/components/navigation/QrScannerModal";

const FloorMap3DViewer = dynamic(
  () =>
    import("@/components/navigation/FloorMap3DViewer").then(
      (mod) => mod.FloorMap3DViewer,
    ),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[500px] items-center justify-center rounded-2xl border border-white/15 bg-[#0c0a14] text-sm text-slate-300">
        Loading 3D campus map...
      </div>
    ),
  },
);
import {
  computeRoute,
  rankFacultyEntrances,
  type DirectionStep,
  type NavigationRoom,
} from "@/lib/routing/engine";
import { buildNavigateHref } from "@/lib/routing/qr";
import type { NavigationPageData } from "@/lib/routing/queries";

type NavigationWorkbenchProps = {
  data: NavigationPageData;
  initialStart: string;
  initialDest: string;
};

type SearchableOption = {
  value: string;
  nodeId: string | null;
  floorId: string | null;
  label: string;
  sublabel: string;
  searchHaystack: string;
  group: string;
  roomCode?: string;
};

function formatRoomOptionLabel(room: NavigationRoom): string {
  const displayName = room.name_ms ?? room.name ?? room.name_en ?? room.code;
  return `${room.code} — ${displayName}`;
}

type SearchablePickerProps = {
  id: string;
  label: string;
  placeholder: string;
  options: SearchableOption[];
  selectedOption: SearchableOption | null;
  onSelect: (option: SearchableOption | null) => void;
};

function SearchablePicker({
  id,
  label,
  placeholder,
  options,
  selectedOption,
  onSelect,
}: SearchablePickerProps) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return options.slice(0, 24);
    }
    const tokens = q.split(/\s+/).filter(Boolean);
    return options
      .filter((opt) =>
        tokens.every((token) => opt.searchHaystack.includes(token)),
      )
      .slice(0, 20);
  }, [options, query]);

  const grouped = useMemo(() => {
    const map = new Map<string, SearchableOption[]>();
    for (const opt of filtered) {
      const list = map.get(opt.group) ?? [];
      list.push(opt);
      map.set(opt.group, list);
    }
    return [...map.entries()];
  }, [filtered]);

  const displayValue = open ? query : selectedOption?.label ?? query;

  return (
    <div className="relative" ref={containerRef}>
      <label
        className="mb-1.5 block text-xs font-semibold tracking-wider text-slate-300 uppercase"
        htmlFor={id}
      >
        {label}
      </label>
      <div className="relative flex items-center">
        <input
          aria-autocomplete="list"
          aria-controls={`${id}-listbox`}
          aria-expanded={open}
          autoComplete="off"
          className="min-h-12 w-full rounded-xl border border-white/15 bg-[#100d19] py-2.5 pr-10 pl-3.5 text-sm text-white placeholder:text-slate-400 outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-400/40"
          id={id}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
          }}
          onFocus={() => {
            setQuery("");
            setOpen(true);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setOpen(false);
            } else if (event.key === "Enter" && open && filtered.length > 0) {
              event.preventDefault();
              onSelect(filtered[0]!);
              setQuery("");
              setOpen(false);
            }
          }}
          placeholder={placeholder}
          role="combobox"
          type="text"
          value={displayValue}
        />
        {selectedOption || query ? (
          <button
            aria-label={`Clear ${label.toLowerCase()}`}
            className="absolute right-2.5 flex h-7 w-7 items-center justify-center rounded-lg text-sm text-slate-400 hover:bg-white/10 hover:text-white"
            onClick={() => {
              onSelect(null);
              setQuery("");
              setOpen(false);
            }}
            type="button"
          >
            ×
          </button>
        ) : null}
      </div>

      {open ? (
        <div
          className="absolute z-30 mt-1.5 max-h-72 w-full overflow-y-auto rounded-2xl border border-white/15 bg-[#141022] p-2 shadow-2xl"
          id={`${id}-listbox`}
          role="listbox"
        >
          {grouped.length === 0 ? (
            <p className="px-3 py-4 text-center text-xs text-slate-400">
              No matching locations found.
            </p>
          ) : (
            grouped.map(([group, groupOptions]) => (
              <div className="mb-2 last:mb-0" key={group}>
                <p className="px-2.5 py-1 text-[10px] font-bold tracking-wider text-violet-300 uppercase">
                  {group}
                </p>
                <ul className="space-y-0.5">
                  {groupOptions.map((option) => {
                    const isSelected = selectedOption?.value === option.value;
                    return (
                      <li key={`${group}-${option.value}`}>
                        <button
                          className={
                            isSelected
                              ? "flex w-full flex-col rounded-xl bg-violet-600/35 px-3 py-2 text-left text-xs text-white"
                              : "flex w-full flex-col rounded-xl px-3 py-2 text-left text-xs text-slate-100 hover:bg-white/10"
                          }
                          onClick={() => {
                            onSelect(option);
                            setQuery("");
                            setOpen(false);
                          }}
                          type="button"
                        >
                          <span className="font-semibold">{option.label}</span>
                          <span className="text-[11px] text-slate-400">
                            {option.sublabel}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}

export function NavigationWorkbench({
  data,
  initialStart,
  initialDest,
}: NavigationWorkbenchProps) {
  const [startValue, setStartValue] = useState(initialStart);
  const [destCode, setDestCode] = useState(initialDest);
  const [accessibleOnly, setAccessibleOnly] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [qrNotice, setQrNotice] = useState<string | null>(null);
  const [shareCopied, setShareCopied] = useState(false);
  const [selectedMapRoomCode, setSelectedMapRoomCode] = useState<string | null>(
    null,
  );
  const [activeStepIndex, setActiveStepIndex] = useState<number | null>(null);
  const [mapMode, setMapMode] = useState<"2d" | "3d">("2d");

  const hasGraphData = data.nodes.length > 0 && data.edges.length > 0;

  const floorsById = useMemo(
    () => new Map(data.floors.map((floor) => [floor.id, floor])),
    [data.floors],
  );

  const nodesById = useMemo(
    () => new Map(data.nodes.map((node) => [node.id, node])),
    [data.nodes],
  );

  const startOptions = useMemo<SearchableOption[]>(() => {
    const options: SearchableOption[] = [];

    for (const node of data.nodes) {
      if (
        node.node_type === "entrance" ||
        node.node_type === "block_connector"
      ) {
        const floor = floorsById.get(node.floor_id);
        const locationLabel = floor
          ? `${floor.block}${floor.name ? ` · ${floor.name}` : ""}`
          : "FCSIT";
        const label = node.landmark_label ?? "Entrance";
        options.push({
          value: node.id,
          nodeId: node.id,
          floorId: node.floor_id,
          label,
          sublabel: locationLabel,
          searchHaystack: `${label} ${locationLabel} entrance pintu`.toLowerCase(),
          group: "Entrances & bridges",
        });
      }
    }

    for (const checkpoint of data.checkpoints) {
      const node = nodesById.get(checkpoint.node_id);
      const floor = node ? floorsById.get(node.floor_id) : null;
      const loc = floor ? `${floor.block} · ${floor.name ?? ""}` : "FCSIT";
      const label = checkpoint.label
        ? `${checkpoint.label} (${checkpoint.code})`
        : checkpoint.code;
      options.push({
        value: checkpoint.code,
        nodeId: checkpoint.node_id,
        floorId: node?.floor_id ?? null,
        label,
        sublabel: `QR Checkpoint · ${loc}`,
        searchHaystack: `${checkpoint.code} ${checkpoint.label ?? ""} qr ${loc}`.toLowerCase(),
        group: "QR checkpoints",
      });
    }

    for (const room of data.rooms) {
      const floorLabel = room.floor?.name
        ? `${room.block} · ${room.floor.name}`
        : room.block;
      const label = formatRoomOptionLabel(room);
      options.push({
        value: room.code,
        nodeId: room.graph_node_id,
        floorId: room.floor_id,
        label,
        sublabel: `${floorLabel}${room.name_en ? ` · ${room.name_en}` : ""}`,
        searchHaystack:
          `${room.code} ${room.name_ms ?? ""} ${room.name_en ?? ""} ${room.name ?? ""} ${floorLabel} ${room.room_type}`.toLowerCase(),
        group: `${room.block} rooms`,
        roomCode: room.code,
      });
    }

    return options;
  }, [data.checkpoints, data.nodes, data.rooms, floorsById, nodesById]);

  const destOptions = useMemo<SearchableOption[]>(() => {
    return data.rooms.map((room) => {
      const floorLabel = room.floor?.name
        ? `${room.block} · ${room.floor.name}`
        : room.block;
      return {
        value: room.code,
        nodeId: room.graph_node_id,
        floorId: room.floor_id,
        label: formatRoomOptionLabel(room),
        sublabel: `${floorLabel}${room.name_en ? ` · ${room.name_en}` : ""}`,
        searchHaystack:
          `${room.code} ${room.name_ms ?? ""} ${room.name_en ?? ""} ${room.name ?? ""} ${floorLabel} ${room.room_type}`.toLowerCase(),
        group: `${room.block} rooms`,
        roomCode: room.code,
      };
    });
  }, [data.rooms]);

  const matchedStart = useMemo(() => {
    if (!startValue.trim()) {
      return null;
    }
    const normalized = startValue.trim().toLowerCase();
    return (
      startOptions.find(
        (option) => option.value.toLowerCase() === normalized,
      ) ?? null
    );
  }, [startOptions, startValue]);

  const selectedDestRoom = useMemo(() => {
    if (!destCode.trim()) {
      return null;
    }
    const normalized = destCode.trim().toLowerCase();
    return (
      data.rooms.find((room) => room.code.toLowerCase() === normalized) ?? null
    );
  }, [data.rooms, destCode]);

  const matchedDestOption = useMemo(() => {
    if (!selectedDestRoom) return null;
    return (
      destOptions.find(
        (opt) => opt.value.toLowerCase() === selectedDestRoom.code.toLowerCase(),
      ) ?? null
    );
  }, [destOptions, selectedDestRoom]);

  // Determine sensible initial floor for the 2D map
  const defaultFloorId =
    matchedStart?.floorId ??
    selectedDestRoom?.floor_id ??
    data.floors[0]?.id ??
    "";

  const [activeFloorId, setActiveFloorId] = useState<string>(defaultFloorId);

  // Sync URL query params (?start=&dest=)
  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    const nextHref = buildNavigateHref({
      start: matchedStart?.value ?? (startValue.trim() || null),
      dest: selectedDestRoom?.code ?? (destCode.trim() || null),
    });
    const currentHref = `${window.location.pathname}${window.location.search}`;
    if (nextHref !== currentHref) {
      window.history.replaceState(null, "", nextHref);
    }
  }, [destCode, matchedStart, selectedDestRoom, startValue]);

  // Compute route via ngraph.path
  const routeResult = useMemo(() => {
    if (
      !hasGraphData ||
      !matchedStart?.nodeId ||
      !selectedDestRoom?.graph_node_id
    ) {
      return null;
    }

    return computeRoute(
      {
        floors: data.floors,
        nodes: data.nodes,
        edges: data.edges,
        rooms: data.rooms,
      },
      matchedStart.nodeId,
      selectedDestRoom.graph_node_id,
      { accessibleOnly },
    );
  }, [
    accessibleOnly,
    data.edges,
    data.floors,
    data.nodes,
    data.rooms,
    hasGraphData,
    matchedStart,
    selectedDestRoom,
  ]);

  // Ranked faculty entrances for the selected destination
  const rankedEntrances = useMemo(() => {
    if (!hasGraphData || !selectedDestRoom?.graph_node_id) {
      return [];
    }
    return rankFacultyEntrances(
      {
        floors: data.floors,
        nodes: data.nodes,
        edges: data.edges,
        rooms: data.rooms,
      },
      selectedDestRoom.graph_node_id,
      { accessibleOnly },
    );
  }, [
    accessibleOnly,
    data.edges,
    data.floors,
    data.nodes,
    data.rooms,
    hasGraphData,
    selectedDestRoom,
  ]);

  const activeRoute = routeResult && routeResult.ok ? routeResult.route : null;
  const activeStep =
    activeRoute && activeStepIndex !== null
      ? activeRoute.steps[activeStepIndex] ?? null
      : null;

  const canSwap = Boolean(
    matchedStart?.roomCode && selectedDestRoom?.code,
  );

  const handleSwap = () => {
    if (!canSwap || !matchedStart?.roomCode || !selectedDestRoom) {
      return;
    }
    const previousStart = matchedStart.roomCode;
    setStartValue(selectedDestRoom.code);
    setDestCode(previousStart);
    setActiveStepIndex(null);
    setQrNotice(null);
    if (selectedDestRoom.floor_id) {
      setActiveFloorId(selectedDestRoom.floor_id);
    }
  };

  const handleReset = () => {
    setStartValue("");
    setDestCode("");
    setAccessibleOnly(false);
    setActiveStepIndex(null);
    setSelectedMapRoomCode(null);
    setQrNotice(null);
  };

  const handleCopyShareLink = async () => {
    if (typeof window === "undefined") return;
    const href = `${window.location.origin}${buildNavigateHref({
      start: matchedStart?.value ?? (startValue.trim() || null),
      dest: selectedDestRoom?.code ?? (destCode.trim() || null),
    })}`;
    try {
      await navigator.clipboard.writeText(href);
      setShareCopied(true);
      window.setTimeout(() => setShareCopied(false), 2200);
    } catch {
      // Fallback ignored if clipboard permissions are restricted
    }
  };

  const handleQrDetected = (checkpointCode: string) => {
    setStartValue(checkpointCode);
    setActiveStepIndex(null);
    const knownCheckpoint = data.checkpoints.find(
      (cp) => cp.code.toLowerCase() === checkpointCode.toLowerCase(),
    );
    if (knownCheckpoint) {
      const node = nodesById.get(knownCheckpoint.node_id);
      if (node) {
        setActiveFloorId(node.floor_id);
      }
      setQrNotice(
        `Starting point set from QR checkpoint: ${knownCheckpoint.label ?? knownCheckpoint.code}.`,
      );
    } else {
      setQrNotice(
        `Scanned QR checkpoint "${checkpointCode}". This checkpoint is not linked to a floor-plan node yet.`,
      );
    }
  };

  const handleSelectStep = (step: DirectionStep, index: number) => {
    setActiveStepIndex(index);
    setActiveFloorId(step.floorId);
  };

  const handleSelectStartOption = (option: SearchableOption | null) => {
    setStartValue(option?.value ?? "");
    setActiveStepIndex(null);
    setQrNotice(null);
    if (option?.floorId) {
      setActiveFloorId(option.floorId);
    }
  };

  const handleSelectDestOption = (option: SearchableOption | null) => {
    setDestCode(option?.value ?? "");
    setActiveStepIndex(null);
    if (option?.floorId && !matchedStart) {
      setActiveFloorId(option.floorId);
    }
  };

  const unmatchedStartCode =
    startValue.trim() && !matchedStart ? startValue.trim() : null;

  return (
    <div className="space-y-6">
      {/* Route Planner Control Card */}
      <section className="rounded-3xl border border-white/12 bg-[#171422]/90 p-5 shadow-xl sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-white">
              Plan your indoor route
            </h2>
            <p className="mt-0.5 text-sm text-slate-300">
              Search in Malay or English, tap any room on the 2D map, pick a
              faculty entrance, or scan a nearby QR checkpoint.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              className="fin-btn-primary min-h-10 rounded-xl px-4 text-sm font-semibold text-white"
              onClick={() => setScannerOpen(true)}
              type="button"
            >
              Scan QR
            </button>
            {matchedStart || selectedDestRoom ? (
              <button
                className="min-h-10 rounded-xl border border-white/15 bg-white/5 px-3.5 text-xs font-semibold text-slate-200 hover:bg-white/10"
                onClick={() => void handleCopyShareLink()}
                type="button"
              >
                {shareCopied ? "Link copied!" : "Copy route link"}
              </button>
            ) : null}
            {startValue || destCode ? (
              <button
                className="min-h-10 rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-medium text-slate-300 hover:bg-white/10 hover:text-white"
                onClick={handleReset}
                type="button"
              >
                Reset
              </button>
            ) : null}
          </div>
        </div>

        {qrNotice ? (
          <p
            className="mt-4 rounded-xl border border-violet-400/35 bg-violet-500/15 px-4 py-2.5 text-sm text-violet-100"
            role="status"
          >
            {qrNotice}
          </p>
        ) : null}

        {unmatchedStartCode ? (
          <p
            className="mt-4 rounded-xl border border-amber-400/35 bg-amber-950/50 px-4 py-2.5 text-sm text-amber-100"
            role="status"
          >
            Start checkpoint{" "}
            <span className="font-mono font-semibold">
              {unmatchedStartCode}
            </span>{" "}
            was received from the link/QR code, but it is not registered in the
            navigation graph yet.
          </p>
        ) : null}

        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <SearchablePicker
            id="nav-start"
            label="Starting point"
            onSelect={handleSelectStartOption}
            options={startOptions}
            placeholder="Search entrance, QR code, or room..."
            selectedOption={matchedStart}
          />

          <SearchablePicker
            id="nav-dest"
            label="Destination room"
            onSelect={handleSelectDestOption}
            options={destOptions}
            placeholder="Search room code, Malay or English name..."
            selectedOption={matchedDestOption}
          />
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-200">
            <input
              checked={accessibleOnly}
              className="h-4 w-4 rounded border-white/30 bg-[#100d19] accent-violet-500"
              onChange={(event) => {
                setAccessibleOnly(event.target.checked);
                setActiveStepIndex(null);
              }}
              type="checkbox"
            />
            Step-free route (lifts &amp; ramps only — avoid stairs)
          </label>

          {canSwap ? (
            <button
              className="min-h-9 rounded-xl border border-white/15 bg-white/5 px-3.5 text-xs font-semibold text-slate-200 hover:bg-white/10"
              onClick={handleSwap}
              type="button"
            >
              ⇅ Swap start &amp; destination
            </button>
          ) : null}
        </div>

        {/* Ranked Faculty Entrance Quick-Picks when a Destination is selected */}
        {rankedEntrances.length > 0 ? (
          <div className="mt-4 border-t border-white/10 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold tracking-wider text-slate-300 uppercase">
                Quick start from faculty entrances (fastest first)
              </p>
              <span className="text-[11px] text-slate-400">
                Tap an entrance to route from there
              </span>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {rankedEntrances.map((entrance, idx) => {
                const isActive = matchedStart?.nodeId === entrance.nodeId;
                return (
                  <button
                    className={
                      isActive
                        ? "inline-flex items-center gap-2 rounded-xl border border-teal-400/60 bg-teal-500/20 px-3 py-2 text-left text-xs font-semibold text-teal-100"
                        : "inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#100d19] px-3 py-2 text-left text-xs text-slate-200 transition hover:border-violet-400/40 hover:bg-white/5"
                    }
                    key={entrance.nodeId}
                    onClick={() => {
                      setStartValue(entrance.nodeId);
                      setActiveStepIndex(null);
                      setQrNotice(null);
                      const n = nodesById.get(entrance.nodeId);
                      if (n) setActiveFloorId(n.floor_id);
                    }}
                    type="button"
                  >
                    <span>
                      {idx === 0 ? "★ " : ""}
                      {entrance.label}
                    </span>
                    <span className="rounded-md bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-violet-200">
                      {entrance.estimatedLabel} · {entrance.totalDistanceMeters}m
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
      </section>

      {/* Destination Banner */}
      {selectedDestRoom ? (
        <section className="rounded-3xl border border-white/30 bg-[#cfc9dc] p-5 text-slate-950 shadow-xl sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-bold tracking-[0.14em] text-violet-800 uppercase">
                Destination · {selectedDestRoom.block}
                {selectedDestRoom.floor?.name
                  ? ` · ${selectedDestRoom.floor.name}`
                  : ""}
              </p>
              <h2 className="mt-1 text-2xl font-bold text-slate-950">
                {selectedDestRoom.code}
              </h2>
              <p className="mt-1 text-sm font-medium text-slate-800">
                {selectedDestRoom.name_ms ?? selectedDestRoom.name ?? ""}
                {selectedDestRoom.name_en
                  ? ` · ${selectedDestRoom.name_en}`
                  : ""}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                className="inline-flex min-h-11 items-center rounded-xl border border-slate-900/15 bg-white/80 px-4 text-sm font-semibold text-slate-900 hover:bg-white"
                onClick={() => setActiveFloorId(selectedDestRoom.floor_id)}
                type="button"
              >
                Show on map
              </button>
              <Link
                className="inline-flex min-h-11 items-center rounded-xl border border-slate-900/15 bg-white/80 px-4 text-sm font-semibold text-slate-900 hover:bg-white"
                href={`/rooms/${encodeURIComponent(selectedDestRoom.code)}`}
              >
                Room details
              </Link>
              <Link
                className="fin-btn-primary inline-flex min-h-11 items-center rounded-xl px-4 text-sm font-semibold text-white"
                href={`/bookings?room=${encodeURIComponent(selectedDestRoom.code)}`}
              >
                Book slot
              </Link>
            </div>
          </div>
        </section>
      ) : null}

      {/* Main Split: Interactive 2D/3D Floor Map (7 cols) + Guided Directions (5 cols) */}
      <div className="grid gap-6 lg:grid-cols-12">
        <section className="rounded-3xl border border-white/12 bg-[#171422]/90 p-5 shadow-xl sm:p-6 lg:col-span-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-white">
                {mapMode === "3d"
                  ? "Interactive 3D Campus Map"
                  : "Interactive 2D Floor Map"}
              </h2>
              <p className="text-xs text-slate-400">
                {mapMode === "3d"
                  ? "Orbit, zoom, and inspect all 6 floors, 3D stairs, railings, bridges, and continuous multi-floor routes."
                  : "Pinch or scroll to zoom, drag to pan, and tap any room polygon to inspect or navigate."}
              </p>
            </div>

            <div
              aria-label="Map view mode"
              className="inline-flex rounded-xl border border-white/15 bg-[#100d19] p-1 text-xs font-semibold"
              role="group"
            >
              <button
                aria-pressed={mapMode === "2d"}
                className={
                  mapMode === "2d"
                    ? "fin-btn-primary rounded-lg px-3.5 py-1.5 text-white"
                    : "rounded-lg px-3.5 py-1.5 text-slate-300 hover:text-white"
                }
                onClick={() => setMapMode("2d")}
                type="button"
              >
                2D Map
              </button>
              <button
                aria-pressed={mapMode === "3d"}
                className={
                  mapMode === "3d"
                    ? "fin-btn-primary rounded-lg px-3.5 py-1.5 text-white"
                    : "rounded-lg px-3.5 py-1.5 text-slate-300 hover:text-white"
                }
                onClick={() => setMapMode("3d")}
                type="button"
              >
                3D Map
              </button>
            </div>
          </div>

          {mapMode === "3d" ? (
            <FloorMap3DViewer
              activeStep={activeStep}
              activeStepIndex={activeStepIndex}
              destRoomCode={selectedDestRoom?.code ?? null}
              floors={data.floors}
              nodes={data.nodes}
              onSelectRoom={(room) =>
                setSelectedMapRoomCode(room?.code ?? null)
              }
              onSetDestRoom={(code) => {
                setDestCode(code);
                setActiveStepIndex(null);
                setSelectedMapRoomCode(null);
              }}
              onSetStartRoom={(code) => {
                setStartValue(code);
                setActiveStepIndex(null);
                setSelectedMapRoomCode(null);
                setQrNotice(null);
              }}
              rooms={data.rooms}
              route={activeRoute}
              selectedRoomCode={selectedMapRoomCode}
              startNodeId={matchedStart?.nodeId ?? null}
              startRoomCode={matchedStart?.roomCode ?? null}
            />
          ) : (
            <FloorMapViewer
              activeFloorId={activeFloorId}
              activeStep={activeStep}
              activeStepIndex={activeStepIndex}
              checkpoints={data.checkpoints}
              destRoomCode={selectedDestRoom?.code ?? null}
              floors={data.floors}
              nodes={data.nodes}
              onSelectFloor={(floorId) => {
                setActiveFloorId(floorId);
                if (activeStep && activeStep.floorId !== floorId) {
                  setActiveStepIndex(null);
                }
              }}
              onSelectRoom={(room) =>
                setSelectedMapRoomCode(room?.code ?? null)
              }
              onSetDestRoom={(code) => {
                setDestCode(code);
                setActiveStepIndex(null);
                setSelectedMapRoomCode(null);
              }}
              onSetStartRoom={(code) => {
                setStartValue(code);
                setActiveStepIndex(null);
                setSelectedMapRoomCode(null);
                setQrNotice(null);
              }}
              rooms={data.rooms}
              route={activeRoute}
              selectedRoomCode={selectedMapRoomCode}
              startNodeId={matchedStart?.nodeId ?? null}
              startRoomCode={matchedStart?.roomCode ?? null}
            />
          )}
        </section>

        <section className="rounded-3xl border border-white/12 bg-[#171422]/90 p-5 shadow-xl sm:p-6 lg:col-span-5">
          <h2 className="text-lg font-semibold text-white">
            Step-by-step directions
          </h2>

          {!hasGraphData ? (
            <div className="mt-4 rounded-2xl border border-white/10 bg-white/5 p-5 text-sm leading-6 text-slate-300">
              <p className="font-semibold text-white">
                Floor-plan navigation graph is not seeded yet
              </p>
              <p className="mt-1.5">
                Apply the navigation graph migration to activate step-by-step
                routing across Blok A and Blok B.
              </p>
            </div>
          ) : !matchedStart || !selectedDestRoom ? (
            <div className="mt-4 space-y-3 rounded-2xl border border-white/10 bg-white/5 p-5 text-sm text-slate-300">
              <p className="font-semibold text-white">Ready to navigate</p>
              <p className="text-xs leading-5 text-slate-300">
                Select both a starting point (or pick one of the ranked faculty
                entrances above) and a destination room to generate
                turn-by-turn indoor directions.
              </p>
              <p className="text-xs leading-5 text-slate-400">
                Tip: You can also tap any colored room on the 2D floor map to
                set it as Start or Destination.
              </p>
            </div>
          ) : activeRoute ? (
            <div className="mt-4">
              <DirectionsList
                accessibleOnly={accessibleOnly}
                activeStepIndex={activeStepIndex}
                onFitRoute={() => setActiveStepIndex(null)}
                onSelectStep={handleSelectStep}
                route={activeRoute}
              />
            </div>
          ) : (
            <div
              className="mt-4 space-y-3 rounded-2xl border border-amber-400/35 bg-amber-950/50 px-4 py-3 text-sm text-amber-100"
              role="alert"
            >
              <p>
                {(routeResult && !routeResult.ok ? routeResult.message : null) ??
                  "One of the selected locations is not yet linked to a navigation graph node."}
              </p>
              {accessibleOnly ? (
                <button
                  className="fin-btn-primary min-h-9 rounded-xl px-3.5 text-xs font-semibold text-white"
                  onClick={() => {
                    setAccessibleOnly(false);
                    setActiveStepIndex(null);
                  }}
                  type="button"
                >
                  Switch to standard route (with stairs)
                </button>
              ) : null}
            </div>
          )}
        </section>
      </div>

      <QrScannerModal
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={handleQrDetected}
      />
    </div>
  );
}
