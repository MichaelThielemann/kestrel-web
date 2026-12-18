import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

export const NOTICES_FILE = "third-party-notices.txt";

const LICENSE_BLOCK = /^\s*\/\*!([\s\S]*?)\*\//;

/** The text of the leading `/*! … *\/` license block of a source file, or `null` when it has none. */
export function extractNotice(source: string): string | null {
  const block = LICENSE_BLOCK.exec(source)?.[1];
  return block === undefined ? null : `${block.trim()}\n`;
}

const SEPARATOR = "\n---\n\n";

/** Writes the notices of the given source files (a `.txt` file whole, any other its leading license block), in order, to `<publicDir>/third-party-notices.txt`, after the text of a file of that name already there; returns whether the file carries the notices. */
export async function writeNotices(publicDir: string, sources: readonly string[]): Promise<boolean> {
  const notices: string[] = [];
  for (const source of sources) {
    const text = await readFile(source, "utf8").catch(() => null);
    const notice = text === null ? null : source.endsWith(".txt") ? `${text.trim()}\n` : extractNotice(text);
    if (notice !== null) notices.push(notice);
  }
  if (notices.length === 0) return false;
  const own = notices.join(SEPARATOR);
  const target = join(publicDir, NOTICES_FILE);
  const existing = await readFile(target, "utf8").catch(() => "");
  if (existing.includes(own)) return true;
  await mkdir(publicDir, { recursive: true });
  await writeFile(target, existing.trim() === "" ? own : `${existing.trimEnd()}\n${SEPARATOR}${own}`);
  return true;
}
