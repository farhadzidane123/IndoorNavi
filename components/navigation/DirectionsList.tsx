import type { ComputedRoute, DirectionStep } from "@/lib/routing/engine";

function stepBadge(kind: DirectionStep["kind"]) {
  switch (kind) {
    case "start":
      return {
        label: "Start",
        classes: "bg-teal-500/20 text-teal-200 border border-teal-400/30",
      };
    case "stairs":
      return {
        label: "Stairs",
        classes: "bg-amber-500/20 text-amber-200 border border-amber-400/30",
      };
    case "lift":
      return {
        label: "Lift",
        classes: "bg-indigo-500/20 text-indigo-200 border border-indigo-400/30",
      };
    case "bridge":
      return {
        label: "Bridge",
        classes: "bg-violet-500/25 text-violet-200 border border-violet-400/35",
      };
    case "arrive":
      return {
        label: "Arrive",
        classes: "bg-emerald-500/20 text-emerald-200 border border-emerald-400/30",
      };
    default:
      return {
        label: "Walk",
        classes: "bg-white/10 text-slate-200 border border-white/15",
      };
  }
}

type DirectionsListProps = {
  route: ComputedRoute;
  accessibleOnly?: boolean;
  activeStepIndex?: number | null;
  onSelectStep?: (step: DirectionStep, index: number) => void;
  onFitRoute?: () => void;
};

export function DirectionsList({
  route,
  accessibleOnly = false,
  activeStepIndex = null,
  onSelectStep,
  onFitRoute,
}: DirectionsListProps) {
  const floorChangeLabel =
    route.floorChanges === 0
      ? "Same floor"
      : route.floorChanges === 1
        ? "1 floor change"
        : `${route.floorChanges} floor changes`;

  const canPrev = activeStepIndex !== null && activeStepIndex > 0;
  const canNext =
    route.steps.length > 0 &&
    (activeStepIndex === null || activeStepIndex < route.steps.length - 1);

  const handlePrev = () => {
    if (!onSelectStep || activeStepIndex === null || activeStepIndex <= 0) {
      return;
    }
    const prevIdx = activeStepIndex - 1;
    const step = route.steps[prevIdx];
    if (step) onSelectStep(step, prevIdx);
  };

  const handleNext = () => {
    if (!onSelectStep || route.steps.length === 0) return;
    const nextIdx = activeStepIndex === null ? 0 : activeStepIndex + 1;
    const step = route.steps[nextIdx];
    if (step) onSelectStep(step, nextIdx);
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3">
          <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            Estimated time
          </p>
          <p className="mt-1 text-xl font-bold text-white">
            {route.estimatedLabel}
          </p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3">
          <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            Distance
          </p>
          <p className="mt-1 text-xl font-bold text-white">
            ~{route.totalDistanceMeters} m
          </p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3">
          <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            Level changes
          </p>
          <p className="mt-1 text-sm font-semibold text-violet-200">
            {floorChangeLabel}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {accessibleOnly ? (
            <span className="rounded-full border border-emerald-400/35 bg-emerald-500/20 px-3 py-1 text-xs font-semibold text-emerald-200">
              Step-free route (lifts &amp; ramps)
            </span>
          ) : null}
          {route.usesLift ? (
            <span className="rounded-full border border-indigo-400/30 bg-indigo-500/20 px-3 py-1 text-xs font-semibold text-indigo-200">
              Uses Lift B
            </span>
          ) : null}
          {route.usesStairs ? (
            <span className="rounded-full border border-amber-400/30 bg-amber-500/20 px-3 py-1 text-xs font-semibold text-amber-200">
              Uses stairs
            </span>
          ) : null}
          {route.crossesBridge ? (
            <span className="rounded-full border border-violet-400/35 bg-violet-500/20 px-3 py-1 text-xs font-semibold text-violet-200">
              Crosses inter-block bridge
            </span>
          ) : null}
        </div>

        {onSelectStep ? (
          <div className="flex items-center gap-1.5">
            <button
              className="min-h-8 rounded-lg border border-white/15 bg-white/5 px-2.5 text-xs font-semibold text-slate-200 hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-40"
              disabled={!canPrev}
              onClick={handlePrev}
              type="button"
            >
              ← Prev
            </button>
            <button
              className="fin-btn-primary min-h-8 rounded-lg px-2.5 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40"
              disabled={!canNext}
              onClick={handleNext}
              type="button"
            >
              {activeStepIndex === null ? "Guide me →" : "Next →"}
            </button>
            {activeStepIndex !== null && onFitRoute ? (
              <button
                className="min-h-8 rounded-lg border border-white/15 bg-white/5 px-2.5 text-xs font-medium text-slate-300 hover:bg-white/15 hover:text-white"
                onClick={onFitRoute}
                type="button"
              >
                Full route
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      <p className="text-xs text-slate-400">
        Tap any step below to focus that point on the 2D floor map.
      </p>

      <ol className="space-y-2.5">
        {route.steps.map((step, index) => {
          const badge = stepBadge(step.kind);
          const isActive = activeStepIndex === index;
          const floorPill = step.toFloorName
            ? `${step.toBlock ?? step.block} · ${step.toFloorName}`
            : `${step.block} · ${step.floorName}`;

          return (
            <li key={step.id}>
              <button
                aria-current={isActive ? "step" : undefined}
                className={
                  isActive
                    ? "flex w-full items-start gap-3 rounded-2xl border border-sky-400/60 bg-sky-500/15 p-3.5 text-left shadow-md transition"
                    : "flex w-full items-start gap-3 rounded-2xl border border-white/10 bg-[#110e1c] p-3.5 text-left transition hover:border-violet-400/40 hover:bg-[#191529]"
                }
                onClick={() => onSelectStep?.(step, index)}
                type="button"
              >
                <span
                  className={
                    isActive
                      ? "flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-sky-500 text-xs font-bold text-white shadow-sm"
                      : "flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-violet-600 text-xs font-bold text-white shadow-sm"
                  }
                >
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${badge.classes}`}
                    >
                      {badge.label}
                    </span>
                    <span className="text-xs text-slate-400">{floorPill}</span>
                    {step.distanceMeters > 0 ? (
                      <span className="ml-auto font-mono text-[11px] text-slate-400">
                        ~{step.distanceMeters} m
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1.5 text-sm leading-6 text-slate-100">
                    {step.instruction}
                  </p>
                </div>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
