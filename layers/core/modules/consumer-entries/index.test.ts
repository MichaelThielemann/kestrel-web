import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { orphanedEntryWarning } from "./orphans";

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "kestrel-web-entries-"));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function write(path: string): void {
  mkdirSync(join(root, path, ".."), { recursive: true });
  writeFileSync(join(root, path), "export {};\n");
}

describe("orphanedEntryWarning", () => {
  it("stays silent for a project without any of these files", () => {
    expect(orphanedEntryWarning(root)).toBeUndefined();
  });

  it("names a pipeline file that nothing loads because pipelines/index.ts is missing", () => {
    write("pipelines/greet.ts");
    const warning = orphanedEntryWarning(root) ?? "";
    expect(warning).toContain("pipelines/greet.ts");
    expect(warning).toContain("pipelines/index.ts");
    expect(warning).toContain("restart");
  });

  it("names a modules.ts that nothing loads and points at kestrel.modules.ts", () => {
    write("modules.ts");
    const warning = orphanedEntryWarning(root) ?? "";
    expect(warning).toContain("modules.ts is not read");
    expect(warning).toContain("kestrel.modules.ts");
  });

  it("stays silent once pipelines/index.ts exists", () => {
    write("pipelines/index.ts");
    write("pipelines/greet.ts");
    write("modules.ts");
    expect(orphanedEntryWarning(root)).toBeUndefined();
  });

  it("does not name declaration and test files next to the pipelines", () => {
    write("pipelines/types.d.ts");
    write("pipelines/greet.test.ts");
    expect(orphanedEntryWarning(root)).toBeUndefined();
    write("pipelines/greet.ts");
    const warning = orphanedEntryWarning(root) ?? "";
    expect(warning).toContain("pipelines/greet.ts is not read as a pipeline entry");
    expect(warning).not.toContain("types.d.ts");
    expect(warning).not.toContain("greet.test.ts");
  });

  it("does not count pipelines/index.ts alone or a folder without pipeline files", () => {
    mkdirSync(join(root, "pipelines"));
    expect(orphanedEntryWarning(root)).toBeUndefined();
    write("pipelines/readme.md");
    expect(orphanedEntryWarning(root)).toBeUndefined();
  });
});
