import { expect, test } from "../../support/fixtures.ts";

test("the build serves the third-party notices of the admin icons", async ({ visitor }) => {
  const response = await visitor.get("/third-party-notices.txt");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("text/plain");
  const text = await response.text();
  expect(text).toContain("Lucide Icons and Contributors");
  expect(text).toContain("The MIT License (MIT)");
});
