export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - 4 * (1 - t) ** 3);
/** Goes slightly past the end and settles back. */
export const easeWithWobble = (t: number) => {
  const eased = easeInOut(Math.min(1, t / 0.72));
  return eased + (t > 0.5 ? 0.035 * Math.sin(((t - 0.5) / 0.5) * Math.PI * 2) * (1 - t) * 2 : 0);
};
