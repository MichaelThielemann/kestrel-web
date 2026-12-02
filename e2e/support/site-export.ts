import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { SITE_DIR } from "./env.ts";

/** Reads a file of the static export, or answers an empty string while it does not exist. */
export function siteFile(name: string): string {
  const file = join(SITE_DIR, name);
  return existsSync(file) ? readFileSync(file, "utf8") : "";
}

/** The file of the exported page at `path`. */
export function pageFile(path: string): string {
  return join(SITE_DIR, path === "/" ? "" : path.slice(1), "index.html");
}

/** The exported page at `path` as HTML, or an empty string while its file does not exist. */
export function exportedPage(path: string): string {
  const file = pageFile(path);
  return existsSync(file) ? readFileSync(file, "utf8") : "";
}

/** Undoes the escaping the export applies to text it writes into attributes and XML. */
export function decode(value: string): string {
  return value.replaceAll("&quot;", '"').replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");
}

/** The paths of every page the export holds as a file, in sorted order. */
export function exportedPaths(dir = SITE_DIR, prefix = ""): string[] {
  const paths: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (!statSync(full).isDirectory()) {
      if (entry === "index.html") paths.push(prefix === "" ? "/" : prefix);
    } else if (prefix !== "" || (entry !== "_nuxt" && entry !== "media")) {
      paths.push(...exportedPaths(full, `${prefix}/${entry}`));
    }
  }
  return paths.sort();
}

/** The addresses listed in the exported sitemap. */
export function sitemapLocs(): string[] {
  return [...siteFile("sitemap.xml").matchAll(/<loc>([^<]*)<\/loc>/g)].map((match) => decode(match[1] ?? ""));
}
