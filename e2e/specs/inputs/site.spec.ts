import { INPUT_FIELDS, type InputDeclaration, type InputPlace } from "../../inputs/kinds.ts";
import { createBlocks, inputField, INPUTS, openBlock } from "../../inputs/site.ts";
import { idOf } from "../../support/api.ts";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";

test.use({ storageState: ADMIN_STATE });

const fields: ReadonlyArray<[string, InputDeclaration]> = Object.entries(INPUT_FIELDS);
const namesIn = (place: InputPlace): string[] => fields.filter(([, field]) => field.missingIn?.[place] === undefined).map(([name]) => name);

test("the block and its rows show every field", async ({ page, adminApi }) => {
  await openBlock(page, await createBlocks(adminApi, "inputs-fields", [{ rows: [{}] }]));
  for (const place of ["block", "row"] as const) for (const name of namesIn(place)) await expect(inputField(page, place, name), `${place} ${name}`).toBeVisible();
});

test("the collection shows every field", async ({ page, adminApi }) => {
  const id = idOf(await adminApi.call("POST", `/${INPUTS}`, { slug: "inputs-fields" }));
  await page.goto(`/admin/${INPUTS}/${id}`);
  for (const name of namesIn("collection")) await expect(inputField(page, "collection", name), name).toBeVisible();
});
