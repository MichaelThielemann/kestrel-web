import { idOf } from "../../support/api.ts";
import { expect, test } from "../../support/fixtures.ts";

test("two updates of one page without a version condition are both kept when they touch different keys, and the later one wins on the same key", async ({ adminApi }) => {
  const id = idOf(await adminApi.call("POST", "/pages", { locale: "de", slug: "parallel", title: "Parallel", status: "draft", layout: "eins" }));
  try {
    await adminApi.call("PATCH", `/pages/${id}`, { locale: "de", title: "Titel von A" });
    await adminApi.call("PATCH", `/pages/${id}`, { locale: "de", layout: "zwei" });
    const merged = await adminApi.call("GET", `/admin/pages/${id}?locale=de`);
    expect(merged.title).toBe("Titel von A");
    expect(merged.layout).toBe("zwei");

    await adminApi.call("PATCH", `/pages/${id}`, { locale: "de", title: "Titel von A" });
    await adminApi.call("PATCH", `/pages/${id}`, { locale: "de", title: "Titel von B" });
    const last = await adminApi.call("GET", `/admin/pages/${id}?locale=de`);
    expect(last.title).toBe("Titel von B");
    expect(last.layout).toBe("zwei");
  } finally {
    await adminApi.raw("DELETE", `/pages/${id}`);
  }
});
