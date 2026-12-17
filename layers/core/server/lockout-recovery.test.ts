import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { boot } from "@michaelthielemann/kestrel";
import { boundaryCast } from "@michaelthielemann/kestrel/cast";
import { definePipeline } from "@michaelthielemann/kestrel/definePipeline";
import { silentLogger } from "@michaelthielemann/kestrel/logger";
import audit from "@michaelthielemann/kestrel-audit-persistence";
import authnMulti from "@michaelthielemann/kestrel-authn-multi";
import { hashPassword, verifyPassword } from "@michaelthielemann/kestrel-authn-multi/impl";
import mfa from "@michaelthielemann/kestrel-mfa-totp";
import persistence from "@michaelthielemann/kestrel-persistence-sqlite";

const GUIDE = readFileSync(new URL("../../../docs/deployment.md", import.meta.url), "utf8");
const SCRIPT = /```js\n(import \{ randomUUID \}[\s\S]*?)```/.exec(GUIDE)?.[1] ?? "";
const OLD_PASSWORD = "the owner's long password";
const NEW_PASSWORD = "a replacement password";
const MFA_KEY = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

let directory = "";

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "kestrel-web-recovery-"));
  writeFileSync(join(directory, "recover.mjs"), SCRIPT);
});

afterEach(() => {
  rmSync(directory, { recursive: true, force: true });
});

function runScript(file: string, args: string[], env: Record<string, string>) {
  const inherited = Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => typeof entry[1] === "string" && entry[0] !== "FACTOR" && entry[0] !== "NEW_PASSWORD_HASH"));
  return spawnSync(process.execPath, ["--disable-warning=ExperimentalWarning", join(directory, "recover.mjs"), file, ...args], { env: { ...inherited, ...env }, encoding: "utf8" });
}

describe("the recovery script of the deployment guide", () => {
  it("resets the password and the factor of the only administrator while the instance runs", async () => {
    const file = join(directory, "kestrel.db");
    const kestrel = await boot({
      config: {
        modules: [
          { use: "@michaelthielemann/kestrel-persistence-sqlite", config: { file } },
          { use: "@michaelthielemann/kestrel-authn-multi", config: { bootstrap: { username: "owner", passwordHash: hashPassword(OLD_PASSWORD), roles: ["admin"] } } },
          { use: "@michaelthielemann/kestrel-mfa-totp", config: { secretKey: MFA_KEY, enforce: "none" } },
          { use: "@michaelthielemann/kestrel-audit-persistence", config: {} },
        ],
        triggers: [],
        http: null,
      },
      modules: [persistence, authnMulti, mfa, audit],
      pipelines: [
        definePipeline({ name: "login", steps: ["authn.login", "mfa.check"] }),
        definePipeline({ name: "setup", steps: ["mfa.startSetup"] }),
        definePipeline({ name: "whoami", steps: ["authn.requireUser", "authn.loadIdentity"] }),
      ],
      logger: silentLogger,
    });
    const post = (pipeline: string, body: Record<string, unknown>, headers: Record<string, string> = {}) => kestrel.run(pipeline, { trigger: { kind: "http", name: `POST /${pipeline}` }, ip: "198.51.100.7", headers, body });
    try {
      const session = await post("login", { username: "owner", password: OLD_PASSWORD });
      const token = boundaryCast<{ token: string }>(session.result, "json").token;
      expect((await post("setup", { username: "owner", password: OLD_PASSWORD })).status).toBe(200);
      expect((await post("whoami", {}, { authorization: `Bearer ${token}` })).status).toBe(200);

      const listing = runScript(file, [], {});
      expect(listing.status).toBe(0);
      const id = listing.stdout.split(" ")[0] ?? "";

      const run = runScript(file, [id], { FACTOR: "delete", NEW_PASSWORD_HASH: hashPassword(NEW_PASSWORD, { format: "scrypt" }) });
      expect(run.stderr).toBe("");
      expect(run.status).toBe(0);

      expect((await post("whoami", {}, { authorization: `Bearer ${token}` })).status).toBe(401);
      expect((await post("login", { username: "owner", password: OLD_PASSWORD })).status).toBe(401);
      expect((await post("login", { username: "owner", password: NEW_PASSWORD })).status).toBe(200);

      const db = new DatabaseSync(file, { readOnly: true });
      try {
        expect(db.prepare('SELECT COUNT(*) AS n FROM mfa_factors WHERE "userId" = ?').get(id)).toMatchObject({ n: 0 });
        const entries = db.prepare('SELECT "event", "identityId", "params" FROM audit_entries WHERE "event" LIKE \'user.%\' ORDER BY "event"').all();
        expect(entries.map((entry) => entry.event)).toEqual(["user.passwordSet", "user.secondFactorReset"]);
        expect(entries.every((entry) => entry.identityId === null && entry.params === JSON.stringify({ id, via: "database" }))).toBe(true);
      } finally {
        db.close();
      }
    } finally {
      await kestrel.stop();
    }
  });

  it("makes a hash that kestrel verifies from the one-liner in the guide, reading the password from stdin", async () => {
    const code = /printf '%s' "\$PW" \| node -e '([^']*)'/.exec(GUIDE)?.[1] ?? "";
    expect(code).toContain("readFileSync(0");
    const child = spawn(process.execPath, ["-e", code]);
    let stdout = "";
    child.stdout.on("data", (chunk: Buffer) => void (stdout += chunk.toString()));
    child.stdin.end(NEW_PASSWORD);
    await new Promise((resolve) => child.on("close", resolve));
    expect(verifyPassword(NEW_PASSWORD, stdout.trim())).toBe(true);
    expect(verifyPassword("another password", stdout.trim())).toBe(false);
  });
});
