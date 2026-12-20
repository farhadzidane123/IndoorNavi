import type {
  DirectionKind,
  DirectionStep,
  ResolvedNavigationNode,
  RouteLeg,
} from "../../types/domain.ts";
import {
  STRAIGHT_ANGLE_THRESHOLD_DEGREES,
  U_TURN_ANGLE_THRESHOLD_DEGREES,
} from "./constants.ts";

type WalkingDirection = "walk" | "turn_left" | "turn_right" | "turn_around";

function isWalkingDirection(kind: DirectionKind): kind is WalkingDirection {
  return ["walk", "turn_left", "turn_right", "turn_around"].includes(kind);
}

function getTurn(
  before: ResolvedNavigationNode,
  at: ResolvedNavigationNode,
  after: ResolvedNavigationNode,
): WalkingDirection {
  const inX = at.x - before.x;
  const inY = at.y - before.y;
  const outX = after.x - at.x;
  const outY = after.y - at.y;
  if ((inX === 0 && inY === 0) || (outX === 0 && outY === 0)) return "walk";

  // SVG's y axis points down, so a positive cross product means turn right.
  const angle =
    (Math.atan2(inX * outY - inY * outX, inX * outX + inY * outY) * 180) /
    Math.PI;
  if (Math.abs(angle) < STRAIGHT_ANGLE_THRESHOLD_DEGREES) return "walk";
  if (Math.abs(angle) >= U_TURN_ANGLE_THRESHOLD_DEGREES) return "turn_around";
  return angle > 0 ? "turn_right" : "turn_left";
}

function walkingInstruction(
  kind: WalkingDirection,
  distance: number,
  landmark?: string | null,
): string {
  const action = {
    walk: "Walk",
    turn_left: "Turn left and walk",
    turn_right: "Turn right and walk",
    turn_around: "Turn around and walk",
  }[kind];
  const distanceText =
    distance > 0 && distance < 1
      ? "less than 1 m"
      : `${Math.round(distance)} m`;
  return `${action} ${distanceText}${landmark ? ` toward ${landmark}` : ""}.`;
}

export function generateDirections(
  nodes: readonly ResolvedNavigationNode[],
  legs: readonly RouteLeg[],
): DirectionStep[] {
  if (nodes.length === 0 || nodes.length !== legs.length + 1) {
    throw new Error(
      "Directions require an ordered route with one leg per link.",
    );
  }
  const steps: DirectionStep[] = [];

  for (const [index, leg] of legs.entries()) {
    const from = nodes[index];
    const to = nodes[index + 1];
    if (!from || !to) throw new Error("Missing direction waypoint.");
    const before = nodes[index - 1];
    const previousLeg = legs[index - 1];
    const step = {
      kind: leg.kind,
      fromNodeId: from.id,
      toNodeId: to.id,
      fromFloorId: from.floorId,
      toFloorId: to.floorId,
      distanceMeters: leg.distanceMeters,
      estimatedSeconds: leg.estimatedSeconds,
    };
    // Keep each floor's coordinate frame separate, including after the bridge.
    if (leg.kind === "walk") {
      const turn =
        before && previousLeg?.kind === "walk"
          ? getTurn(before, from, to)
          : "walk";
      const previousStep = steps.at(-1);
      if (
        turn === "walk" &&
        previousLeg?.kind === "walk" &&
        !from.landmarkLabel &&
        previousStep &&
        isWalkingDirection(previousStep.kind)
      ) {
        previousStep.toNodeId = to.id;
        previousStep.toFloorId = to.floorId;
        previousStep.distanceMeters += leg.distanceMeters;
        previousStep.estimatedSeconds += leg.estimatedSeconds;
        previousStep.instruction = walkingInstruction(
          previousStep.kind,
          previousStep.distanceMeters,
          to.landmarkLabel,
        );
      } else {
        steps.push({
          ...step,
          kind: turn,
          instruction: walkingInstruction(
            turn,
            leg.distanceMeters,
            to.landmarkLabel,
          ),
        });
      }
      continue;
    }

    let instruction: string;
    if (leg.kind === "bridge") {
      instruction = `Cross the bridge${from.landmarkLabel ? ` at ${from.landmarkLabel}` : ""} to ${to.floor.block}, ${to.floor.name}.`;
    } else if (leg.kind === "stairs") {
      const direction = to.floor.level > from.floor.level ? "up" : "down";
      instruction = `Take ${from.landmarkLabel ?? "the stairs"} ${direction} to ${to.floor.name}.`;
    } else {
      instruction = `Take ${from.landmarkLabel ?? "the lift"} to ${to.floor.name}.`;
    }
    steps.push({ ...step, instruction });
  }

  const destination = nodes.at(-1);
  if (!destination) throw new Error("Missing route destination.");
  steps.push({
    kind: "arrive",
    fromNodeId: destination.id,
    toNodeId: destination.id,
    fromFloorId: destination.floorId,
    toFloorId: destination.floorId,
    distanceMeters: 0,
    estimatedSeconds: 0,
    instruction:
      nodes.length === 1
        ? `You are already at ${destination.landmarkLabel ?? "your destination"}.`
        : `Arrive at ${destination.landmarkLabel ?? "your destination"}.`,
  });
  return steps;
}
