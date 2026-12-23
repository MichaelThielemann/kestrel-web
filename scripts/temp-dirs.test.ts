import { chmodSync, existsSync, globSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { removeTempDirs, tempDir } from "../test-setup/temp-dir.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const TEST_SOURCES = ["{layers,packages,scripts,e2e}/**/*.{test,spec}.ts", "{layers,packages}/**/__fixtures__/*.ts"];
const OWN_DIRECTORY_CALL = /\bmkdtemp(?:Sync)?\s*\(/;

function testSources(): string[] {
  const found = globSync(TEST_SOURCES, { cwd: root, exclude: (path) => path.endsWith("node_modules") });
  return found.map((path) => path.replaceAll("\\", "/")).filter((path) => path !== "scripts/temp-dirs.test.ts" && statSync(join(root, path)).isFile());
}

describe("temporary directories of the tests", () => {
  it("are all made through tempDir, which removes them", () => {
    const sources = testSources();
    expect(sources.length).toBeGreaterThan(400);
    expect(sources.filter((path) => OWN_DIRECTORY_CALL.test(readFileSync(join(root, path), "utf8")))).toEqual([]);
  });

  it("are removed after every test file in every project", () => {
    const config = readFileSync(join(root, "vitest.config.ts"), "utf8");
    expect(config.match(/setupFiles: \[removeTempDirs,/g)).toHaveLength(config.match(/setupFiles:/g)?.length ?? 0);
  });

  it("are removed with their content, also below a directory without write permission", () => {
    const dir = tempDir("kestrel-web-temp-dirs-");
    const locked = join(dir, "locked");
    mkdirSync(locked);
    writeFileSync(join(locked, "file"), "");
    chmodSync(locked, 0o500);
    removeTempDirs();
    expect(existsSync(dir)).toBe(false);
  });
});
