import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ADMIN = fileURLToPath(new URL("../layers/admin/app", import.meta.url));
const MIXINS = join("assets", "scss", "_mixins.scss");
const HIDING = /clip:\s*rect\(0|clip-path:\s*inset\(\s*(50|100)%/;

const styleFiles = readdirSync(ADMIN, { recursive: true, encoding: "utf8" }).filter((file) => /\.(vue|scss|css)$/.test(file));

describe("visually hidden content in the admin", () => {
  it("is only ever hidden through the sr-only mixin", () => {
    const own = styleFiles.filter((file) => file !== MIXINS && HIDING.test(readFileSync(join(ADMIN, file), "utf8")));
    expect(own.map((file) => relative(ADMIN, join(ADMIN, file)))).toEqual([]);
  });

  it("is placed at the origin of its containing block, so it cannot stretch a box that nobody can scroll", () => {
    const mixin = /@mixin sr-only \{([^}]*)\}/.exec(readFileSync(join(ADMIN, MIXINS), "utf8"))?.[1] ?? "";
    expect(mixin).toMatch(/\n\s*position: absolute;/);
    expect(mixin).toMatch(/\n\s*top: 0;/);
    expect(mixin).toMatch(/\n\s*left: 0;/);
  });
});
