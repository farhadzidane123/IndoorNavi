# Routing integration

Updated: 2027-01-01

The application continues to call engine.ts. Its existing snake_case data inputs, computeRoute/rankFacultyEntrances exports, result reasons, route fields, direction instructions, and formatting are preserved from main. No frontend files, map assets, database schemas, or seed data were changed by this refactor.

## Modules

- engine.ts: public controller and compatibility exports.
- domain.ts (types/): main's shared navigation contracts.
- constants.ts: defaults of 1.2 m/s, 25 s stairs, 35 s lift, and 10 s bridge.
- validation.ts and graph.ts: data diagnostics and directed graph construction.
- route.ts: reusable snapshot planner and A* search.
- heuristic.ts: approved consistent lower bound on main's geometric heuristic.
- timing.ts: shared configuration, transition costs, and time formatting.
- directions.ts: main's landmark/distance instructions and floor segments, without orientation calculations.
- accessibility.ts: stairs and stepped ground-connection restrictions.
- entrances.ts: existing entrance selection/ranking with one planner per ranking operation.

## Configuration and reuse

Existing calls remain valid. Programmatic overrides use the optional configuration field:

```ts
computeRoute(data, start, destination, {
  accessibleOnly: true,
  configuration: { walkingSpeedMps: 1, liftPenaltySeconds: 40 },
});
const planner = createRoutePlanner(data, options);
planner.findRoute(start, destination);
```

The planner clones its input and configuration. Recreate it when node/edge data, availability (represented by added/removed connections), configuration, or accessibility restrictions change. There is no persistent cache. Entrance ranking creates one graph and reuses its A* search across candidate entrances. The frontend continues using its existing public calls.

Search cost is distance plus transition seconds multiplied by speed; displayed seconds use the same distance and penalties divided by speed, rounded exactly as main. Accessibility restrictions block edges regardless of cost. Both the upper bridge and stepped ground-level walkway are legitimate connections; the latter remains blocked in step-free mode.

The A* heuristic retains the 0.04 geometric scale where safe. It is bounded by same-floor edge cost per coordinate unit and the cheapest outgoing floor transition. This makes zero-cost links and custom configurations safe without assuming coordinates are metres. This adjustment was explicitly approved by the user.

## Validation

Development defaults to strict validation. Production defaults to tolerant validation: invalid individual edges are excluded and reported; ambiguous IDs/connections, invalid nodes/floors, malformed structures, or overflowing costs prevent routing with the existing no_path failure shape. No invalid distance becomes a zero-cost link. Tests can explicitly select validationMode. Logs contain validation diagnostics, not environment values or user records.

## Verification

The baseline passed 55 tests (both engines), type-check, lint, and build. After consolidation, tests exercise the application's engine only. Representative campus routes, full direction objects, and entrance rankings are compared with a captured main baseline. Independent shortest-path tests, accessibility, malformed input, configuration, directed/asymmetric links, zero cycles, overflow, and snapshot reuse are covered.

Browser automation was attempted but the browser host was unavailable. The navigation deep link returned HTTP 200; visual 2D/3D interaction and camera scanning remain manual regression checks. No commit or push was performed.
