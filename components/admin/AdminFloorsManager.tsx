"use client";

import { useActionState, useMemo, useState } from "react";
import Link from "next/link";
import {
  deleteQrCheckpoint,
  updateNodeLandmark,
  updateRoomMapBinding,
  upsertQrCheckpoint,
  type FloorAdminActionState,
} from "@/app/admin/floors/actions";
import { FloorMapViewer } from "@/components/navigation/FloorMapViewer";
import type { NavigationNode, NavigationRoom } from "@/lib/routing/engine";
import type { NavigationPageData } from "@/lib/routing/queries";

const initialState: FloorAdminActionState = {};

type AdminFloorsManagerProps = {
  data: NavigationPageData;
};

function RoomBindingRow({
  room,
  floorNodes,
}: {
  room: NavigationRoom;
  floorNodes: NavigationNode[];
}) {
  const [svgId, setSvgId] = useState(room.svg_element_id ?? "");
  const [nodeId, setNodeId] = useState(room.graph_node_id ?? "");
  const [state, action, pending] = useActionState(
    updateRoomMapBinding,
    initialState,
  );

  return (
    <tr className="border-t border-white/10 text-xs">
      <td className="px-3 py-2.5 font-mono font-semibold text-violet-300">
        {room.code}
      </td>
      <td className="px-3 py-2.5 text-slate-200">
        {room.name_ms ?? room.name ?? room.code}
      </td>
      <td className="px-3 py-2.5" colSpan={2}>
        <form action={action} className="flex flex-wrap items-center gap-2">
          <input name="roomId" type="hidden" value={room.id} />
          <input
            aria-label={`SVG ID for ${room.code}`}
            className="min-h-9 w-40 rounded-lg border border-white/15 bg-[#100d19] px-2.5 font-mono text-xs text-white"
            name="svgElementId"
            onChange={(e) => setSvgId(e.target.value)}
            placeholder="room-CODE"
            type="text"
            value={svgId}
          />
          <select
            aria-label={`Graph node for ${room.code}`}
            className="min-h-9 max-w-56 rounded-lg border border-white/15 bg-[#100d19] px-2 text-xs text-white"
            name="graphNodeId"
            onChange={(e) => setNodeId(e.target.value)}
            value={nodeId}
          >
            <option value="">Unbound</option>
            {floorNodes.map((n) => (
              <option key={n.id} value={n.id}>
                [{n.node_type}] {n.landmark_label ?? `(${n.x}, ${n.y})`}
              </option>
            ))}
          </select>
          <button
            className="min-h-9 rounded-lg border border-violet-400/35 bg-violet-500/20 px-3 text-xs font-semibold text-violet-100 hover:bg-violet-500/35 disabled:opacity-50"
            disabled={pending}
            type="submit"
          >
            {pending ? "Saving..." : "Save"}
          </button>
          {state.success ? (
            <span className="text-[11px] text-emerald-300">Saved</span>
          ) : null}
          {state.error ? (
            <span className="text-[11px] text-rose-300">{state.error}</span>
          ) : null}
        </form>
      </td>
    </tr>
  );
}

function DeleteQrButton({ checkpointId }: { checkpointId: string }) {
  const [state, action, pending] = useActionState(
    deleteQrCheckpoint,
    initialState,
  );
  return (
    <form action={action} className="inline-flex items-center gap-1.5">
      <input name="checkpointId" type="hidden" value={checkpointId} />
      <button
        className="min-h-8 rounded-lg border border-rose-400/30 bg-rose-500/15 px-2.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/30 disabled:opacity-50"
        disabled={pending}
        type="submit"
      >
        {pending ? "..." : "Remove"}
      </button>
      {state.error ? (
        <span className="text-[11px] text-rose-300">{state.error}</span>
      ) : null}
    </form>
  );
}

export function AdminFloorsManager({ data }: AdminFloorsManagerProps) {
  const [activeFloorId, setActiveFloorId] = useState(data.floors[0]?.id ?? "");
  const [selectedNodeId, setSelectedNodeId] = useState<string>("");
  const [copiedQrCode, setCopiedQrCode] = useState<string | null>(null);

  const [qrState, qrAction, qrPending] = useActionState(
    upsertQrCheckpoint,
    initialState,
  );
  const [nodeState, nodeAction, nodePending] = useActionState(
    updateNodeLandmark,
    initialState,
  );

  const floorsById = useMemo(
    () => new Map(data.floors.map((f) => [f.id, f])),
    [data.floors],
  );
  const nodesById = useMemo(
    () => new Map(data.nodes.map((n) => [n.id, n])),
    [data.nodes],
  );

  const floorNodes = useMemo(
    () => data.nodes.filter((n) => n.floor_id === activeFloorId),
    [activeFloorId, data.nodes],
  );

  const floorRooms = useMemo(
    () => data.rooms.filter((r) => r.floor_id === activeFloorId),
    [activeFloorId, data.rooms],
  );

  const selectedNode = selectedNodeId
    ? nodesById.get(selectedNodeId) ?? null
    : null;

  const boundRoomCount = useMemo(
    () =>
      data.rooms.filter((r) => Boolean(r.svg_element_id && r.graph_node_id))
        .length,
    [data.rooms],
  );

  const handleCopyDeepLink = async (code: string) => {
    if (typeof window === "undefined") return;
    const url = `${window.location.origin}/navigate?start=${encodeURIComponent(code)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedQrCode(code);
      window.setTimeout(() => setCopiedQrCode(null), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Overview */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-2xl border border-white/10 bg-[#151221]/95 p-4">
          <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            Floor SVGs
          </p>
          <p className="mt-2 text-2xl font-bold text-white">
            {data.floors.length}
          </p>
          <p className="mt-1 text-xs text-slate-400">Blok A &amp; Blok B</p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-[#151221]/95 p-4">
          <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            Graph Nodes
          </p>
          <p className="mt-2 text-2xl font-bold text-white">
            {data.nodes.length}
          </p>
          <p className="mt-1 text-xs text-sky-300">Doors, corridors, lifts</p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-[#151221]/95 p-4">
          <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            Walkable Edges
          </p>
          <p className="mt-2 text-2xl font-bold text-white">
            {data.edges.length}
          </p>
          <p className="mt-1 text-xs text-violet-300">
            Includes stairs &amp; bridges
          </p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-[#151221]/95 p-4">
          <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            Rooms Linked
          </p>
          <p className="mt-2 text-2xl font-bold text-emerald-300">
            {boundRoomCount}/{data.rooms.length}
          </p>
          <p className="mt-1 text-xs text-slate-400">SVG + door node</p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-[#151221]/95 p-4">
          <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            QR Checkpoints
          </p>
          <p className="mt-2 text-2xl font-bold text-pink-300">
            {data.checkpoints.length}
          </p>
          <p className="mt-1 text-xs text-slate-400">Deep-link anchors</p>
        </div>
      </section>

      {/* Main Split: Interactive Graph Preview (7 cols) + Node / QR Editor (5 cols) */}
      <div className="grid gap-6 lg:grid-cols-12">
        <section className="rounded-3xl border border-white/12 bg-[#171422]/90 p-5 shadow-xl sm:p-6 lg:col-span-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-white">
                Floor SVG &amp; Walkable Graph Inspector
              </h2>
              <p className="text-xs text-slate-400">
                Click any colored graph node to edit its landmark label or
                attach a QR checkpoint.
              </p>
            </div>
            <Link
              className="rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-violet-200 hover:bg-white/10"
              href="/navigate"
            >
              Open public navigator →
            </Link>
          </div>

          <FloorMapViewer
            activeFloorId={activeFloorId}
            checkpoints={data.checkpoints}
            edges={data.edges}
            floors={data.floors}
            highlightNodeId={selectedNodeId || null}
            nodes={data.nodes}
            onSelectFloor={(floorId) => {
              setActiveFloorId(floorId);
              setSelectedNodeId("");
            }}
            onSelectNode={(node) => setSelectedNodeId(node.id)}
            rooms={data.rooms}
            showGraphOverlay
          />
        </section>

        <div className="space-y-6 lg:col-span-5">
          {/* Edit Selected Node Landmark */}
          <section className="rounded-3xl border border-white/12 bg-[#171422]/90 p-5 shadow-xl">
            <h2 className="text-base font-semibold text-white">
              Node Landmark Label
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Landmark labels appear in turn-by-turn walking directions (e.g.
              &ldquo;Lift B&rdquo;, &ldquo;MM1 Junction&rdquo;).
            </p>

            <form action={nodeAction} className="mt-4 space-y-3">
              <div>
                <label
                  className="mb-1 block text-xs font-semibold text-slate-300"
                  htmlFor="admin-node-select"
                >
                  Map node on this floor
                </label>
                <select
                  className="min-h-10 w-full rounded-xl border border-white/15 bg-[#100d19] px-3 text-xs text-white"
                  id="admin-node-select"
                  name="nodeId"
                  onChange={(e) => setSelectedNodeId(e.target.value)}
                  required
                  value={selectedNodeId}
                >
                  <option value="">Click a node on the map or pick here...</option>
                  {floorNodes.map((n) => (
                    <option key={n.id} value={n.id}>
                      [{n.node_type}] {n.landmark_label ?? `(${n.x}, ${n.y})`}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  className="mb-1 block text-xs font-semibold text-slate-300"
                  htmlFor="admin-node-landmark"
                >
                  Landmark label
                </label>
                <input
                  className="min-h-10 w-full rounded-xl border border-white/15 bg-[#100d19] px-3 text-sm text-white placeholder:text-slate-500"
                  defaultValue={selectedNode?.landmark_label ?? ""}
                  id="admin-node-landmark"
                  key={selectedNode?.id ?? "none"}
                  name="landmarkLabel"
                  placeholder="e.g. Blok B Lift Lobby"
                  type="text"
                />
              </div>

              {nodeState.error ? (
                <p className="text-xs text-rose-300" role="alert">
                  {nodeState.error}
                </p>
              ) : null}
              {nodeState.success ? (
                <p className="text-xs text-emerald-300" role="status">
                  {nodeState.success}
                </p>
              ) : null}

              <button
                className="fin-btn-primary min-h-10 rounded-xl px-4 text-xs font-semibold text-white disabled:opacity-50"
                disabled={nodePending || !selectedNodeId}
                type="submit"
              >
                {nodePending ? "Updating..." : "Update landmark"}
              </button>
            </form>
          </section>

          {/* Add / Update QR Checkpoint */}
          <section className="rounded-3xl border border-white/12 bg-[#171422]/90 p-5 shadow-xl">
            <h2 className="text-base font-semibold text-white">
              Add or Update QR Checkpoint
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Bind a printed QR code (e.g.{" "}
              <span className="font-mono text-pink-300">QR_BLOK_A_L2</span>) to
              a walkable floor node.
            </p>

            <form action={qrAction} className="mt-4 space-y-3">
              <div>
                <label
                  className="mb-1 block text-xs font-semibold text-slate-300"
                  htmlFor="qr-code-input"
                >
                  Checkpoint code
                </label>
                <input
                  className="min-h-10 w-full rounded-xl border border-white/15 bg-[#100d19] px-3 font-mono text-sm text-white uppercase placeholder:text-slate-500"
                  id="qr-code-input"
                  name="code"
                  placeholder="QR_BLOK_B_L2_LIFT"
                  required
                  type="text"
                />
              </div>

              <div>
                <label
                  className="mb-1 block text-xs font-semibold text-slate-300"
                  htmlFor="qr-node-select"
                >
                  Anchor node (active floor)
                </label>
                <select
                  className="min-h-10 w-full rounded-xl border border-white/15 bg-[#100d19] px-3 text-xs text-white"
                  id="qr-node-select"
                  name="nodeId"
                  onChange={(e) => setSelectedNodeId(e.target.value)}
                  required
                  value={selectedNodeId}
                >
                  <option value="">Select a floor node...</option>
                  {floorNodes.map((n) => (
                    <option key={n.id} value={n.id}>
                      [{n.node_type}] {n.landmark_label ?? `(${n.x}, ${n.y})`}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  className="mb-1 block text-xs font-semibold text-slate-300"
                  htmlFor="qr-label-input"
                >
                  Display label
                </label>
                <input
                  className="min-h-10 w-full rounded-xl border border-white/15 bg-[#100d19] px-3 text-sm text-white placeholder:text-slate-500"
                  id="qr-label-input"
                  name="label"
                  placeholder="Blok B · Aras Dua Lift Lobby"
                  type="text"
                />
              </div>

              {qrState.error ? (
                <p className="text-xs text-rose-300" role="alert">
                  {qrState.error}
                </p>
              ) : null}
              {qrState.success ? (
                <p className="text-xs text-emerald-300" role="status">
                  {qrState.success}
                </p>
              ) : null}

              <button
                className="fin-btn-primary min-h-10 rounded-xl px-4 text-xs font-semibold text-white disabled:opacity-50"
                disabled={qrPending}
                type="submit"
              >
                {qrPending ? "Saving..." : "Save QR checkpoint"}
              </button>
            </form>
          </section>
        </div>
      </div>

      {/* Registered QR Checkpoints Table */}
      <section className="rounded-3xl border border-white/12 bg-[#171422]/90 p-5 shadow-xl sm:p-6">
        <h2 className="text-lg font-semibold text-white">
          Registered Physical QR Checkpoints ({data.checkpoints.length})
        </h2>
        <p className="mt-1 text-xs text-slate-400">
          Copy any deep link below to encode into printed faculty QR posters.
        </p>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[40rem] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                <th className="px-3 py-2.5">Code</th>
                <th className="px-3 py-2.5">Label</th>
                <th className="px-3 py-2.5">Location</th>
                <th className="px-3 py-2.5">Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.checkpoints.map((cp) => {
                const node = nodesById.get(cp.node_id);
                const floor = node ? floorsById.get(node.floor_id) : null;
                return (
                  <tr className="border-t border-white/10" key={cp.id}>
                    <td className="px-3 py-3 font-mono font-bold text-pink-300">
                      {cp.code}
                    </td>
                    <td className="px-3 py-3 text-slate-100">
                      {cp.label ?? "—"}
                    </td>
                    <td className="px-3 py-3 text-slate-300">
                      {floor
                        ? `${floor.block} · ${floor.name ?? `Level ${floor.level}`}`
                        : "Unknown"}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          className="min-h-8 rounded-lg border border-white/15 bg-white/5 px-2.5 text-xs font-medium text-slate-200 hover:bg-white/15"
                          onClick={() => void handleCopyDeepLink(cp.code)}
                          type="button"
                        >
                          {copiedQrCode === cp.code
                            ? "Copied!"
                            : "Copy deep link"}
                        </button>
                        <Link
                          className="inline-flex min-h-8 items-center rounded-lg border border-violet-400/30 bg-violet-500/15 px-2.5 text-xs font-semibold text-violet-200 hover:bg-violet-500/30"
                          href={`/navigate?start=${encodeURIComponent(cp.code)}`}
                        >
                          Test
                        </Link>
                        <DeleteQrButton checkpointId={cp.id} />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Room SVG & Graph Node Bindings for Active Floor */}
      <section className="rounded-3xl border border-white/12 bg-[#171422]/90 p-5 shadow-xl sm:p-6">
        <h2 className="text-lg font-semibold text-white">
          Room SVG &amp; Graph Bindings ({floorRooms.length} rooms on active
          floor)
        </h2>
        <p className="mt-1 text-xs text-slate-400">
          Each directory room maps to a polygon{" "}
          <span className="font-mono text-violet-300">svg_element_id</span> and
          walkable door node{" "}
          <span className="font-mono text-violet-300">graph_node_id</span>.
        </p>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[42rem] border-collapse text-left">
            <thead>
              <tr className="border-b border-white/10 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                <th className="px-3 py-2.5">Room Code</th>
                <th className="px-3 py-2.5">Name</th>
                <th className="px-3 py-2.5">SVG Element ID &amp; Graph Node</th>
              </tr>
            </thead>
            <tbody>
              {floorRooms.map((room) => (
                <RoomBindingRow
                  floorNodes={floorNodes}
                  key={room.id}
                  room={room}
                />
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
