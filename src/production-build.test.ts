// @vitest-environment node
import { afterEach, expect, test, vi } from "vitest";
import { build, type Rollup } from "vite";

afterEach(() => vi.unstubAllEnvs());

test("the production build has no trace replay in it", async () => {
  vi.stubEnv("NODE_ENV", "production");
  const { output } = (await build({ logLevel: "silent", build: { write: false } })) as Rollup.RollupOutput;
  const code = output.map((file) => (file.type === "chunk" ? file.code : "")).join();
  expect(code).toContain("devicemotion");
  expect(code).not.toContain("left-upside-down");
  expect(code).not.toContain("replay");
});
