import { idOf } from "../../support/api.ts";
import { expect, test } from "../../support/fixtures.ts";

test("a content write without the stored version is refused, naming the parameter, and changes nothing", async ({ adminApi }) => {
  const id = idOf(await adminApi.call("POST", "/pages", { locale: "de", slug: "ohne-version", title: "Ohne Version", status: "draft" }));
  try {
    const update = await adminApi.raw("PATCH", `/pages/${id}`, { locale: "de", title: "Überschrieben" });
    expect(update.status).toBe(400);
    expect(update.text).toContain("$.expectedUpdatedAt");
    expect((await adminApi.raw("PUT", "/settings", { locale: "de", title: "Überschrieben" })).status).toBe(400);
    expect((await adminApi.raw("DELETE", `/pages/${id}/translations/en`)).status).toBe(400);
    expect((await adminApi.call("GET", `/admin/pages/${id}?locale=de`)).title).toBe("Ohne Version");
  } finally {
    await adminApi.raw("DELETE", `/pages/${id}`);
  }
});

test("two updates of one page read in turn are both kept when they touch different keys; one sent with the version read before the other is refused", async ({ adminApi }) => {
  const id = idOf(await adminApi.call("POST", "/pages", { locale: "de", slug: "parallel", title: "Parallel", status: "draft", layout: "eins" }));
  try {
    await adminApi.write("PATCH", `/pages/${id}`, { locale: "de", title: "Titel von A" });
    await adminApi.write("PATCH", `/pages/${id}`, { locale: "de", layout: "zwei" });
    const merged = await adminApi.call("GET", `/admin/pages/${id}?locale=de`);
    expect(merged.title).toBe("Titel von A");
    expect(merged.layout).toBe("zwei");

    const read = await adminApi.versionOf(`/pages/${id}`);
    await adminApi.call("PATCH", `/pages/${id}?expectedUpdatedAt=${read}`, { locale: "de", title: "Titel von A" });
    const late = await adminApi.raw("PATCH", `/pages/${id}?expectedUpdatedAt=${read}`, { locale: "de", title: "Titel von B" });
    expect(late.status).toBe(409);
    expect(late.text).toContain("stale");
    expect((await adminApi.call("GET", `/admin/pages/${id}?locale=de`)).title).toBe("Titel von A");
  } finally {
    await adminApi.raw("DELETE", `/pages/${id}`);
  }
});
