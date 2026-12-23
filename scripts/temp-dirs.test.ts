import { chmodSync, existsSync, globSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { removeTempDirs, tempDir } from "../test-setup/temp-dir.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const TEST_SOURCES = ["{layers,packages,scripts,e2e}/**/*.{test,spec}.ts", "{layers,packages}/**/__fixtures__/*.ts"];
const OWN_DIRECTORY = [/(?<!actual\.)\bmkdtemp\w*\b(?!:)/, /\bmkdir(?:Sync)?\s*\(\s*(?:join|resolve)\(\s*(?:tmpdir\(\)|process\.env\.TMPDIR)/];
const makesOwnDirectory = (source: string): boolean => OWN_DIRECTORY.some((pattern) => pattern.test(source));

function testSources(): string[] {
  const found = globSync(TEST_SOURCES, { cwd: root, exclude: (path) => path.endsWith("node_modules") });
  return found.map((path) => path.replaceAll("\\", "/")).filter((path) => path !== "scripts/temp-dirs.test.ts" && statSync(join(root, path)).isFile());
}

describe("temporary directories of the tests", () => {
  it("are all made through tempDir, which removes them", () => {
    const sources = testSources();
    expect(sources.length).toBeGreaterThan(400);
    expect(sources.filter((path) => makesOwnDirectory(readFileSync(join(root, path), "utf8")))).toEqual([]);
  });

  it.each([
    'const dir = mkdtempSync(join(tmpdir(), "a-"));',
    'import { mkdtempSync as make } from "node:fs";',
    'import { mkdtemp as make } from "node:fs/promises";',
    'using dir = mkdtempDisposableSync(join(tmpdir(), "a-"));',
    'mkdirSync(join(tmpdir(), "a"), { recursive: true });',
  ])("are looked for in %s", (source) => {
    expect(makesOwnDirectory(source)).toBe(true);
  });

  it("are all tried when one cannot be removed, and the first failure is reported", () => {
    const outer = mkdtempSync(join(tmpdir(), "kestrel-web-temp-dirs-"));
    const parent = join(outer, "parent");
    mkdirSync(parent);
    try {
      tempDir("first-", parent);
      const second = tempDir("kestrel-web-temp-dirs-");
      chmodSync(parent, 0o500);
      expect(removeTempDirs).toThrow(/EACCES|EPERM/);
      expect(existsSync(second)).toBe(false);
    } finally {
      chmodSync(parent, 0o700);
      rmSync(outer, { recursive: true, force: true });
    }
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
