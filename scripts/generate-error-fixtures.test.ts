import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));
const fixtureDir = fileURLToPath(new URL("../layers/admin/app/actions/__fixtures__/errors", import.meta.url));

function runCheck(target?: string): { status: number | null; stderr: string } {
  const args = ["--import", "tsx", "scripts/generate-error-fixtures.ts", "--check", ...(target === undefined ? [] : ["--target", target])];
  const result = spawnSync(process.execPath, args, { cwd: repoRoot, encoding: "utf8", timeout: 60_000 });
  return { status: result.status, stderr: result.stderr };
}

describe("generate-error-fixtures.ts --check", { timeout: 60_000 }, () => {
  const workDir = mkdtempSync(join(tmpdir(), "kestrel-generate-error-fixtures-"));

  afterAll(() => {
    rmSync(workDir, { recursive: true, force: true });
  });

  it("passes against the committed answers", () => {
    const { status } = runCheck();
    expect(status).toBe(0);
  });

  it("fails and names the regenerate command when a backend message differs from the committed answer", () => {
    const target = join(workDir, "reworded");
    cpSync(fixtureDir, target, { recursive: true });
    const file = join(target, "path-locale.json");
    writeFileSync(file, readFileSync(file, "utf8").replaceAll("is a locale code and cannot start a path", "is a language code"));

    const { status, stderr } = runCheck(target);
    expect(status).not.toBe(0);
    expect(stderr).toContain("path-locale.json");
    expect(stderr).toContain("pnpm generate:error-fixtures");
  });

  it("fails when an answer the generator no longer produces is still committed", () => {
    const target = join(workDir, "extra");
    cpSync(fixtureDir, target, { recursive: true });
    writeFileSync(join(target, "retired.json"), "{}\n");

    const { status, stderr } = runCheck(target);
    expect(status).not.toBe(0);
    expect(stderr).toContain("retired.json");
    expect(readdirSync(target)).toContain("retired.json");
  });
});
