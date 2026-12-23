import { idOf } from "../../support/api.ts";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";
import { headerAction } from "../../support/header.ts";

test.use({ storageState: ADMIN_STATE });

const LABEL = "replicaCheckpointRetentionSecondsBeforeCompaction";
const VALUE = "600";

test("boot warnings keep the value readable next to a label without a break at 320 px and space the warnings evenly", async ({ page }) => {
  await page.route("**/admin/insights/manifest", async (route) => {
    const response = await route.fetch();
    const manifest: unknown = await response.json();
    const warnings = [
      { code: "first", message: "Erste Warnung.", [LABEL]: VALUE },
      { code: "second", message: "Zweite Warnung." },
    ];
    await route.fulfill({ response, json: Object.assign({}, manifest, { warnings }) });
  });
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/admin/insights?tab=contracts");
  const warnings = page.locator(".insights-warnings");
  await expect(warnings.getByText("Zweite Warnung.")).toBeVisible();

  const facts = await warnings.locator(".ui-fact-list").evaluate((list) => {
    const value = list.querySelector("dd")!.getBoundingClientRect();
    const outer = list.getBoundingClientRect();
    return { value: value.width, over: value.right - outer.right, scroll: list.scrollWidth - list.clientWidth };
  });
  expect(facts.value).toBeGreaterThan(60);
  expect(facts.over).toBeLessThanOrEqual(0.5);
  expect(facts.scroll).toBeLessThanOrEqual(0);

  const gaps = await warnings.evaluate((root) => {
    const hint = root.querySelector(".insights-warnings__hint")!.getBoundingClientRect();
    const [first, second] = Array.from(root.querySelectorAll(".insights-warnings__item"), (item) => item.getBoundingClientRect());
    const badge = root.querySelector(".insights-warnings__item .insights-badge")!.getBoundingClientRect();
    return { lead: Math.round(badge.top - hint.bottom), between: Math.round(second!.top - first!.bottom) };
  });
  expect(gaps.lead).toBe(gaps.between);
});

test("the history preview shows its loading text above the frame until the page in it has loaded", async ({ page, adminApi }) => {
  const id = idOf(await adminApi.call("POST", "/pages", { locale: "de", slug: "vorschau-laden", title: "Erste Fassung", status: "published", body: [] }));
  try {
    await adminApi.write("PATCH", `/pages/${id}`, { locale: "de", title: "Zweite Fassung" });
    let release = (): void => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route((url) => url.searchParams.get("embed") === "1", async (route) => {
      await held;
      await route.continue();
    });
    await page.goto(`/admin/pages/${id}?locale=de`);
    await headerAction(page, "Versionsverlauf");
    const history = page.getByRole("dialog", { name: "Versionsverlauf" });
    await history.getByRole("listbox", { name: "Versionen, neueste zuerst" }).getByRole("option").last().click();
    await history.getByRole("button", { name: "Version in der Vorschau ansehen" }).click();

    const loading = page.locator(".history-preview__loading");
    await expect(page.locator(".history-preview__frame")).toBeAttached();
    const onTop = (): Promise<boolean> =>
      loading.evaluate((element) => {
        const box = element.querySelector("span:last-child")!.getBoundingClientRect();
        return element.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
      });
    await expect.poll(onTop).toBe(true);
    release();
    await expect(loading).toHaveCount(0);
  } finally {
    await adminApi.raw("DELETE", `/pages/${id}`);
  }
});
