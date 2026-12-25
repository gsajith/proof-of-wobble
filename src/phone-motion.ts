import type { MotionSource } from "./motion";

export const hasMotionEvents = () => "DeviceMotionEvent" in window;

/** iPhone browsers have requestPermission. Some others leave it out and need no permission. */
type PermissionGate = { requestPermission?: () => Promise<"granted" | "denied"> };

/** The phone's own motion sensors. */
export const phoneMotion: MotionSource = {
  async requestAccess() {
    const gate = DeviceMotionEvent as PermissionGate;
    if (!gate.requestPermission) return "granted";
    try {
      return (await gate.requestPermission()) === "granted" ? "granted" : "refused";
    } catch {
      return "refused";
    }
  },

  listen(onReading) {
    const handle = (event: DeviceMotionEvent) => {
      const { x, y, z } = event.accelerationIncludingGravity ?? {};
      const { alpha, beta, gamma } = event.rotationRate ?? {};
      // A device without the sensors can still send events, with empty fields.
      if (x == null || y == null || z == null) return;
      if (alpha == null || beta == null || gamma == null) return;
      onReading({
        time: event.timeStamp,
        acceleration: { x, y, z },
        // rotationRate names its axes alpha for x, beta for y and gamma for z. That differs from
        // DeviceOrientationEvent, where alpha is z.
        rotationRate: { x: alpha, y: beta, z: gamma },
      });
    };
    window.addEventListener("devicemotion", handle);
    return () => window.removeEventListener("devicemotion", handle);
  },
};
