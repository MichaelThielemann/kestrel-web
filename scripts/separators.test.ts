import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ADMIN = fileURLToPath(new URL("../layers/admin/app", import.meta.url));
const ROW_INSERT_LINE = join("components", "ui", "InsertDivider.vue");

const ATTRIBUTES = `(?:"[^"]*"|'[^']*'|[^<>"'])*?`;
const NAMED = new RegExp(`<(span|div|hr|li|i)\\b${ATTRIBUTES}\\bclass="[^"]*(?:__sep|__separator|__divider)\\b[^"]*"${ATTRIBUTES}(?:/>|>\\s*</\\1>)|<hr\\b`);
const HAIRLINE = /(?:^|[\s;{])(?:width|height|inline-size|block-size):\s*(?:1px|var\(--k-line\))\s*(?:;|$)/m;
const FILLED = /(?:^|[\s;{])background(?:-color)?:(?!\s*(?:transparent|none))/m;

export function handMadeSeparators(source: string): string[] {
  const markup = NAMED.exec(source)?.[0];
  const rules = (source.match(/\{[^{}]*\}/g) ?? []).filter((rule) => HAIRLINE.test(rule) && FILLED.test(rule));
  return markup === undefined ? rules : [markup, ...rules];
}

const files = readdirSync(ADMIN, { recursive: true, encoding: "utf8" }).filter((file) => /\.(vue|scss|css)$/.test(file));

describe("separators in the admin", () => {
  it("are recognised when built by hand", () => {
    expect(handMadeSeparators('<span v-if="a.length > 0" class="x__sep" aria-hidden="true" />')).toHaveLength(1);
    expect(handMadeSeparators('<span class="x__divider"></span>')).toHaveLength(1);
    expect(handMadeSeparators(".x {\n  height: 1px;\n  background: var(--k-border);\n}")).toHaveLength(1);
    expect(handMadeSeparators('<span class="x__sep" aria-hidden="true">/</span>')).toEqual([]);
    expect(handMadeSeparators(".x {\n  width: 1px;\n  background: transparent;\n}")).toEqual([]);
  });

  it("all come from the primitive", () => {
    const own = files.filter((file) => file !== ROW_INSERT_LINE && handMadeSeparators(readFileSync(join(ADMIN, file), "utf8")).length > 0);
    expect(own.sort()).toEqual([]);
  });
});
