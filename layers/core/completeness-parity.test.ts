import { beforeAll, describe, expect, it } from "vitest";
import { createValidator, type Validator } from "@michaelthielemann/kestrel-validate-jsonschema/impl";
import { silentLogger } from "@michaelthielemann/kestrel/logger";
import { blockSchema } from "./block-schema";
import { completenessBlocks, completenessCases } from "./__fixtures__/completeness-cases";
import { formGaps } from "./app/utils/form-gaps";

let validator: Validator;

beforeAll(async () => {
  validator = await createValidator({ schemas: { "pages.body": blockSchema(completenessBlocks) }, maxDepth: 32, maxNodes: 20_000 }, process.cwd(), silentLogger);
});

const server = (body: unknown[]) => [...validator.gaps("pages.body", body, 1000).paths].sort();
const editor = (body: unknown[]) => formGaps({ fields: { body: { type: "blocks", required: false, unique: false } }, blocks: completenessBlocks }, { body }, 1000).paths.map((path) => path.slice("/body".length)).sort();

function random(seed: number) {
  let state = seed;
  return (n: number) => {
    state = (state * 48271) % 2147483647;
    return state % n;
  };
}

function tree(next: (n: number) => number, depth: number): unknown[] {
  const pick = <T>(...values: T[]): T => values[next(values.length)]!;
  const maybe = (props: Record<string, unknown>) => Object.fromEntries(Object.entries(props).filter(() => next(5) !== 0));
  const links = () => Array.from({ length: next(3) }, () => maybe({ url: pick("", "u", null) }));
  const range = () => pick(null, { from: 1, to: 2 }, { from: null, to: 2 }, { from: 1, to: null });
  return Array.from({ length: next(4) }, () => {
    const type = pick("teaser", "lead", "list", "span", ...(depth < 3 ? ["columns"] : []));
    const props = type === "teaser" ? { title: pick("", "x", null), tags: pick([], ["a"]) }
      : type === "lead" ? { title: pick("", "x", null), more: pick(true, false), label: pick("", "x") }
        : type === "list" ? { items: Array.from({ length: next(3) }, () => maybe({ name: pick("", "n"), links: links() })) }
          : type === "span" ? { when: range(), maybe: range() }
            : {};
    return {
      type,
      props: maybe(props),
      ...(next(5) === 0 ? { hidden: true } : {}),
      ...(type === "columns" ? { slots: { left: tree(next, depth + 1), right: tree(next, depth + 1) } } : {}),
    };
  });
}

describe("the editor and the server find the same empty places", () => {
  it.each(completenessCases)("$name", ({ body, expected }) => {
    expect(server(body)).toEqual(expected);
    expect(editor(body)).toEqual(expected);
  });

  it("in random trees", () => {
    for (let seed = 1; seed <= 500; seed += 1) {
      const body = tree(random(seed), 0);
      expect(editor(body), `seed ${seed}: ${JSON.stringify(body)}`).toEqual(server(body));
    }
  });
});
