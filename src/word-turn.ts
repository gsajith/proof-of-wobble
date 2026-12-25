import { inWorld, type Attitude } from "./attitude";
import type { Axes } from "./motion";

/** Degrees from flat at which the word picks an axis, and up to which it may still change its mind. */
const PICK_DEGREES = 12;
const SURE_DEGREES = 35;
/** This near to upside down the word is done with one half of the flip, and picks again on the way back. */
const OVER_DEGREES = 155;
/** Another axis has to win by this much. */
const CLEARLY = 1.5;
/** How long a change of axis takes to show. */
const CHANGE_MS = 70;

/** Sideways goes over the phone's long edge, and end over end over its short edge. */
export type FlipAxis = "sideways" | "end over end";

export interface WordTurn {
  axis: FlipAxis;
  /** 1 is sideways and 0 is end over end. In between only while the axis changes. */
  sideways: number;
  /** 1 is face up, 0 on edge and -1 face down. */
  open: number;
  /** How far the word's right edge, or its top edge when end over end, is turned away: -1 to 1. */
  away: number;
}

/** Follows which way the phone is being flipped, for the big word. Give it the pose the small phone has. */
export function followWordTurn(): (pose: Pick<Attitude, "up" | "ahead">, elapsed: number) => WordTurn {
  let axis: FlipAxis = "end over end";
  let sideways = 0;
  let picked = false;
  let isOver = false;

  /** The axis that has the most of the turn. Close calls stay with the one before. */
  function pick({ x, y }: Axes, bias: number) {
    const [across, along] = [Math.abs(x), Math.abs(y)];
    if (across > along * (axis === "sideways" ? 1 / bias : bias)) axis = "sideways";
    else axis = "end over end";
  }

  return (pose, elapsed) => {
    /** Where the screen faces. It leans towards the edge that goes down. */
    const facing = inWorld({ x: 0, y: 0, z: 1 }, pose);
    const degrees = (Math.atan2(Math.hypot(facing.x, facing.y), facing.z) * 180) / Math.PI;
    if (degrees < PICK_DEGREES) picked = isOver = false;
    else if (!picked) {
      pick(facing, 1);
      picked = true;
    } else if (degrees > OVER_DEGREES) isOver = true;
    else if (degrees < SURE_DEGREES || isOver) {
      pick(facing, CLEARLY);
      isOver = false;
    }
    const goal = axis === "sideways" ? 1 : 0;
    sideways += (goal - sideways) * (1 - Math.exp(-elapsed / CHANGE_MS));
    if (Math.abs(goal - sideways) < 0.01) sideways = goal;
    return { axis, sideways, open: facing.z, away: axis === "sideways" ? facing.x : facing.y };
  };
}
