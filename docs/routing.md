# 3.0 Navigation: routing foundation

The routing library finds routes over explicitly supplied graph data. It is not connected to Supabase or a navigation page yet. Test coordinates and distances are synthetic and are not suitable for guiding visitors around FCSIT.

## Input and planner lifetime

`createRoutePlanner` in `lib/routing/route.ts` validates a graph snapshot with Zod and builds an `ngraph.graph` instance and reusable `ngraph.path` search. Reuse the planner for queries against the same snapshot; replace it when an administrator changes the graph. There is no global cache.

The application input contract is `NavigationGraphData` in `types/domain.ts`:

- `floors`: ID, block, numeric level, and display name. Actual faculty data must retain levels 0, 2, and 3 and their confirmed labels.
- `nodes`: ID, floor ID, x/y SVG coordinates, node kind, and optional landmark label. SVG x increases right; y increases down.
- `edges`: ID, endpoint node IDs, measured `distanceMeters`, and optional `bidirectional` (defaults to true). A false value allows travel only from `fromNodeId` to `toNodeId`.

Invalid geometry, distances, IDs, references, duplicate connections, configuration, and unsupported floor connections throw when creating the planner. Two distinct edges can describe asymmetric travel only if both are one-way. Bidirectional edges must not be duplicated in reverse.

This is an application contract, not a hand-written database row type. Future database integration should generate `types/database.ts` with the Supabase CLI and adapt the generated rows to this contract.

```ts
import { createRoutePlanner } from "./lib/routing/route.ts";

// Demonstration only: no actual faculty coordinates or distances.
const planner = createRoutePlanner({
  floors: [
    { id: "demo", block: "Synthetic block", level: 0, name: "Demo floor" },
  ],
  nodes: [
    { id: "start", floorId: "demo", x: 0, y: 0, kind: "entrance" },
    {
      id: "end",
      floorId: "demo",
      x: 20,
      y: 0,
      kind: "room_door",
      landmarkLabel: "Demo room",
    },
  ],
  edges: [
    {
      id: "demo-edge",
      fromNodeId: "start",
      toNodeId: "end",
      distanceMeters: 10,
    },
  ],
});

const result = planner.findRoute("start", "end");
if (result.ok) {
  console.log(result.route.directions);
} else {
  console.log(result.error.code); // unknown_start | unknown_destination | no_route
}
```

## Connections, distance, and time

Within a floor, edges represent walking. Between floors in the same block, both endpoint nodes must be stairs or both must be lifts. Between blocks, both must be block connectors; the connection is a bridge even when floor levels differ. Connections are never inferred from floor numbers or directory landmarks. Verified faculty graph data must explicitly connect Blok A Aras Dua to Blok B Aras Tiga at the bridge endpoints.

Paths minimize estimated travel time: measured edge distance divided by walking speed, plus the relevant transition penalty. The search uses a zero heuristic (Dijkstra), since SVG coordinates are not necessarily metre-scaled or comparable between floors. Physical distance is always the sum of measured edge distances, without penalties.

Defaults in `lib/routing/constants.ts` are **provisional estimates**, not measured faculty travel times: speed 1.3 m/s, stairs overhead 20 seconds per inter-floor edge, and lift overhead 30 seconds per inter-floor edge. Bridges have no additional penalty. An edge directly spanning nonconsecutive level labels receives one transition penalty, not a penalty multiplied by the difference between labels. Override the settings when creating the planner and calibrate them before publishing walking estimates.

## Output

A successful route includes start-to-destination node IDs, directed legs with distances and estimated seconds, total physical distance, estimated walking seconds, directions, and ordered floor segments. These are serializable objects; a start equal to the destination has zero distance and an arrival step.

Each floor segment holds points for one consecutive visit to a floor. Re-entering a floor creates another segment. A renderer must not draw lines between different segments or compare coordinates across floors; a one-point segment is a marker rather than a path.

Directions merge straight walks, preserve intermediate landmark stops, describe SVG-based left/right/U-turns, and announce floor and bridge transitions. Turns are not inferred across different floor coordinate frames. Timing and distance totals retain numeric precision; a future UI can round estimates for display.

## Verification and remaining integration

Run `npm.cmd test`, `npm.cmd run typecheck`, `npm.cmd run lint`, and `npm.cmd run build`. Routing tests cover weighted path correctness (including comparison with an independent all-pairs calculation), directed links, unreachable and identical endpoints, zero-distance cycles, floor re-entry, the unequal-level bridge pattern, transition penalties, turns, landmarks, malformed graph data, and time calculations.

Remaining Sprint 2 work requires verified floor plans and graph measurements: database loading, SVG map UI, route overlays, start/destination selection, URL state, QR checkpoints, and timetable-to-navigation links. No faculty graph data is seeded by this increment.
