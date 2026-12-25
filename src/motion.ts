export interface Axes {
  x: number;
  y: number;
  z: number;
}

/** One report from the motion sensors. */
export interface Reading {
  /** Milliseconds, counted from any fixed point. Only differences between readings mean anything. */
  time: number;
  /** Acceleration including gravity, in m/s². Browsers disagree on the sign. */
  acceleration: Axes;
  /** Degrees per second around each axis. */
  rotationRate: Axes;
}

/** A saved signal from one attempt. */
export type Trace = Reading[];

/** Where readings come from: the phone's sensors, or a replayed trace. */
export interface MotionSource {
  /** Asks for motion access. Call it directly from a tap, or iPhone browsers reject it. */
  requestAccess(): Promise<"granted" | "refused">;
  /** Sends readings until the returned function is called. */
  listen(onReading: (reading: Reading) => void): () => void;
}
