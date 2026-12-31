import { AdminFloorsManager } from "@/components/admin/AdminFloorsManager";
import { requireAdmin } from "@/lib/auth/session";
import { getNavigationData } from "@/lib/routing/queries";

export default async function AdminFloorsPage() {
  await requireAdmin("/admin/floors");

  const result = await getNavigationData();
  if (result.error || !result.data) {
    throw new Error(
      result.error ?? "Unable to load floor layouts and navigation graph.",
    );
  }

  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs font-semibold tracking-[0.16em] text-violet-300 uppercase">
          5.2 Floor Layouts, Graph &amp; QR Anchors
        </p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-white">
          Floor maps &amp; QR checkpoints
        </h1>
        <p className="mt-1.5 max-w-2xl text-sm text-slate-300">
          Inspect all 6 FCSIT SVG floor plans, walkable nodes and edges, room
          polygon bindings, and physical QR checkpoint deep links.
        </p>
      </header>

      <AdminFloorsManager data={result.data} />
    </div>
  );
}
