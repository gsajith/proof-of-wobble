import type { Trace } from "./motion";

/**
 * Opens the share sheet with the trace as a file, or copies it when the browser can't share files.
 * Call it directly from a tap: both need one.
 */
export async function saveTrace(trace: Trace): Promise<"shared" | "cancelled" | "copied" | "failed"> {
  const json = JSON.stringify(trace);
  // JSON inside a .txt file, because browsers don't promise to share .json files.
  const files = [new File([json], "trace.txt", { type: "text/plain" })];
  if (navigator.canShare?.({ files })) {
    try {
      await navigator.share({ files });
      return "shared";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "cancelled";
    }
  }
  try {
    await navigator.clipboard.writeText(json);
    return "copied";
  } catch {
    return "failed";
  }
}
