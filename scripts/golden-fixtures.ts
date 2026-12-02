import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { goldenCases, goldenText } from "../layers/core/pipelines/__fixtures__/golden-cases.ts";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));
const dirFlagIndex = process.argv.indexOf("--dir");
const dirValue = dirFlagIndex === -1 ? undefined : process.argv[dirFlagIndex + 1];
if (dirFlagIndex !== -1 && (dirValue === undefined || dirValue.startsWith("--"))) {
  process.stderr.write("--dir needs a directory.\n");
  process.exit(2);
}
const dir = dirValue === undefined ? resolve(repoRoot, "layers/core/pipelines/__fixtures__") : resolve(dirValue);
const check = process.argv.includes("--check");

function read(file: string): string | undefined {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return undefined;
  }
}

const stale: string[] = [];
for (const goldenCase of goldenCases) {
  const file = join(dir, goldenCase.file);
  const text = goldenText(goldenCase.preset());
  if (check) {
    if (read(file) !== text) stale.push(goldenCase.file);
    continue;
  }
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, text);
}

if (stale.length > 0) {
  process.stderr.write(`${stale.join(", ")} differ from what definePreset composes; run pnpm golden:update and review the diff.\n`);
  process.exitCode = 1;
}
