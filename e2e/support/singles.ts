import type { Page } from "@playwright/test";
import { isRecord } from "./api.ts";

/** A single collection with the block editor and one without, which no model of the playground declares. */
export const SINGLES = { blocks: "greeting", flat: "imprint", system: "banner" } as const;

const STORED: Record<string, Record<string, unknown>> = {
  [SINGLES.blocks]: { body: [{ id: "g1", type: "hero", props: { heading: "Willkommen" } }, { id: "g2", type: "prose", props: { body: "<p>Ein Absatz.</p>" } }] },
  [SINGLES.flat]: { title: "Impressum" },
  [SINGLES.system]: { body: [{ id: "b1", type: "hero", props: { heading: "Hinweis" } }] },
};

function declared(pages: Record<string, unknown>, system: boolean): Record<string, unknown>[] {
  const fields = isRecord(pages.fields) ? pages.fields : {};
  const single = (name: string, label: string, field: string): Record<string, unknown> => ({
    ...pages,
    name,
    label: { singular: label, plural: label },
    mode: "single",
    placement: "rail",
    translatable: false,
    routed: false,
    published: false,
    hasSlug: false,
    seo: false,
    status: false,
    layoutField: false,
    startPage: undefined,
    workflow: undefined,
    workingCopy: undefined,
    fields: { [field]: fields[field] },
    fieldLayout: [{ kind: "row", fields: [field], tracks: [1] }],
    capabilities: { get: { method: "GET", path: `/${name}` }, getAny: { method: "GET", path: `/${name}` }, set: { method: "PUT", path: `/${name}` } },
  });
  return [
    single(SINGLES.blocks, "Begrüßung", "body"),
    { ...single(SINGLES.flat, "Impressum", "title"), blocks: { enabled: false }, editor: "fields" },
    ...(system ? [{ ...single(SINGLES.system, "Banner", "body"), placement: "system" }] : []),
  ];
}

/** Lets the admin of this page know the singles, each with stored content; a save of any is refused. `system` adds one with the block editor among the System tabs. */
export async function declareSingles(page: Page, { system = false } = {}): Promise<void> {
  await page.route(/\/api\/admin\/schema(\?|$)/, async (route) => {
    const answer = await route.fetch();
    const schema: unknown = await answer.json();
    if (!isRecord(schema) || !Array.isArray(schema.collections)) return route.fulfill({ response: answer });
    const collections: unknown[] = schema.collections;
    const pages: unknown = collections.find((entry) => isRecord(entry) && entry.name === "pages");
    await route.fulfill({ response: answer, json: { ...schema, collections: [...collections, ...(isRecord(pages) ? declared(pages, system) : [])] } });
  });
  for (const [name, content] of Object.entries(STORED)) {
    await page.route((url) => url.pathname === `/api/${name}`, (route) =>
      route.request().method() === "GET"
        ? route.fulfill({ json: { id: "single", createdAt: 0, updatedAt: 1, ...content } })
        : route.fulfill({ status: 400, json: { error: "refused", code: "VALIDATION", retryable: false } }));
  }
}
