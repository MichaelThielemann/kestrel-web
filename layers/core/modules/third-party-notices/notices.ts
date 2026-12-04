import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

export const NOTICES_FILE = "third-party-notices.txt";

const LICENSE_BLOCK = /^\s*\/\*!([\s\S]*?)\*\//;

/** The text of the leading `/*! … *\/` license block of a source file, or `null` when it has none. */
export function extractNotice(source: string): string | null {
  const block = LICENSE_BLOCK.exec(source)?.[1];
  return block === undefined ? null : `${block.trim()}\n`;
}

/** Writes the notices of the given source files, in order, to `<publicDir>/third-party-notices.txt`; returns whether a file was written. */
export async function writeNotices(publicDir: string, sources: readonly string[]): Promise<boolean> {
  const notices: string[] = [];
  for (const source of sources) {
    const text = await readFile(source, "utf8").catch(() => null);
    const notice = text === null ? null : extractNotice(text);
    if (notice !== null) notices.push(notice);
  }
  if (notices.length === 0) return false;
  await mkdir(publicDir, { recursive: true });
  await writeFile(join(publicDir, NOTICES_FILE), notices.join("\n---\n\n"));
  return true;
}
