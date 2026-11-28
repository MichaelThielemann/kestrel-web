import { expect, test } from "../../support/fixtures.ts";

const ADMIN_HEADERS = {
  "x-frame-options": "SAMEORIGIN",
  "referrer-policy": "same-origin",
  "x-content-type-options": "nosniff",
  "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
};

const ADMIN_CSP = /^script-src 'nonce-([A-Za-z0-9+/]{22}==)' 'strict-dynamic' 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'self'$/;

for (const path of ["/admin", "/admin/", "/admin/login", "/admin/pages"]) {
  test(`${path} answers with the framing, referrer, sniffing and permissions headers`, async ({ visitor }) => {
    const response = await visitor.get(path);
    expect(response.status()).toBe(200);
    expect(response.headers()).toMatchObject(ADMIN_HEADERS);
  });

  test(`${path} answers with a nonce policy whose nonce every script of the shell carries`, async ({ visitor }) => {
    const first = await visitor.get(path);
    const second = await visitor.get(path);
    const nonces = [first, second].map((response) => ADMIN_CSP.exec(response.headers()["content-security-policy"] ?? "")?.[1]);
    expect(nonces[0]).toBeDefined();
    expect(nonces[1]).toBeDefined();
    expect(nonces[0]).not.toBe(nonces[1]);

    const scripts = (await first.text()).match(/<script[\s>][^>]*>/g) ?? [];
    expect(scripts.length).toBeGreaterThan(0);
    for (const script of scripts) expect(script, script).toContain(` nonce="${nonces[0]}"`);
  });
}

for (const path of ["/", "/en", "/_preview/anything"]) {
  test(`${path} does not carry the admin headers`, async ({ visitor }) => {
    const response = await visitor.get(path);
    for (const name of Object.keys(ADMIN_HEADERS)) expect(response.headers()[name], name).toBeUndefined();
    expect(response.headers()["content-security-policy"]).toBeUndefined();
  });
}
