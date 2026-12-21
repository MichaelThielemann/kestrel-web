import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { boot, effectiveModuleConfig } from "@michaelthielemann/kestrel";
import { boundaryCast } from "@michaelthielemann/kestrel/cast";
import { definePipeline } from "@michaelthielemann/kestrel/definePipeline";
import type { Logger } from "@michaelthielemann/kestrel/logger";
import authnMulti from "@michaelthielemann/kestrel-authn-multi";
import { hashPassword, verifyPassword } from "@michaelthielemann/kestrel-authn-multi/impl";
import mfa from "@michaelthielemann/kestrel-mfa-totp";
import { base32Decode, totp } from "@michaelthielemann/kestrel-mfa-totp/impl";
import persistence from "@michaelthielemann/kestrel-persistence-sqlite";
import { presetModuleConfig, type ModuleEntry } from "../pipelines/config";
import { contentModel, features } from "../../../playground/shared/model";
import fieldTypes from "../../../playground/shared/field-types";

const GUIDE = readFileSync(new URL("../../../docs/deployment.md", import.meta.url), "utf8");
const OLD_PASSWORD = "the owner's long password";
const NEW_PASSWORD = "a replacement password";
const MFA_KEY = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const STEP_MS = 30_000;

let directory = "";

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "kestrel-web-recovery-"));
  vi.stubEnv("KESTREL_RECOVERY_USERNAME", undefined);
  vi.stubEnv("KESTREL_RECOVERY_PASSWORD_HASH", undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(directory, { recursive: true, force: true });
});

function recordingLogger(): Logger & { warnings: string[] } {
  const warnings: string[] = [];
  return { warnings, step() {}, info() {}, warn: (message) => void warnings.push(message), error() {} };
}

function configOf(modules: readonly ModuleEntry[], use: string): Record<string, unknown> {
  const entry = modules.find((candidate) => candidate.use === `@michaelthielemann/kestrel-${use}`);
  if (entry === undefined) throw new Error(`no ${use} entry`);
  return boundaryCast<Record<string, unknown>>(effectiveModuleConfig(entry), "host");
}

async function bootFromPreset(bootstrapHash: string, logger: Logger = recordingLogger()) {
  const presetModules = presetModuleConfig({
    dataDir: directory,
    blobstore: { use: "@michaelthielemann/kestrel-blobstore-filesystem", config: { root: resolve(directory, "blobs") } },
    model: contentModel,
    features: [...features, "mfa"],
    fieldTypes,
    roles: { roles: { admin: ["*"] }, anonymous: [] },
    bootstrap: { username: "owner", passwordHash: bootstrapHash },
    mfa: { secretKey: MFA_KEY },
  });
  const kestrel = await boot({
    config: {
      modules: [
        { use: "@michaelthielemann/kestrel-persistence-sqlite", config: { file: join(directory, "kestrel.db") } },
        { use: "@michaelthielemann/kestrel-authn-multi", config: configOf(presetModules, "authn-multi") },
        { use: "@michaelthielemann/kestrel-mfa-totp", config: configOf(presetModules, "mfa-totp") },
      ],
      triggers: [],
      http: null,
    },
    modules: {
      "@michaelthielemann/kestrel-persistence-sqlite": persistence,
      "@michaelthielemann/kestrel-authn-multi": authnMulti,
      "@michaelthielemann/kestrel-mfa-totp": mfa,
    },
    pipelines: [
      definePipeline({ name: "login", steps: ["authn.login", "mfa.check"] }),
      definePipeline({ name: "setup", steps: ["mfa.startSetup"] }),
      definePipeline({ name: "whoami", steps: ["authn.requireUser", "authn.loadIdentity"] }),
    ],
    logger,
  });
  const post = (pipeline: string, body: Record<string, unknown>, headers: Record<string, string> = {}) => kestrel.run(pipeline, { trigger: { kind: "http", name: `POST /${pipeline}` }, ip: "198.51.100.7", headers, body });
  return { kestrel, post };
}

type Post = Awaited<ReturnType<typeof bootFromPreset>>["post"];

async function enroll(post: Post, password: string): Promise<{ token: string; code: (offset: number) => string }> {
  const started = await post("setup", { username: "owner", password });
  expect(started.status).toBe(200);
  const secret = base32Decode(boundaryCast<{ secret: string }>(started.result, "json").secret);
  const code = (offset: number) => totp(secret, Math.floor(Date.now() / STEP_MS) + offset);
  const confirmed = await post("login", { username: "owner", password, code: code(0) });
  expect(confirmed.status).toBe(200);
  return { token: boundaryCast<{ token: string }>(confirmed.result, "json").token, code };
}

describe("emergency access from KESTREL_RECOVERY_USERNAME and KESTREL_RECOVERY_PASSWORD_HASH", () => {
  it("gives the locked-out administrator a new password and a new second factor at the next start, once per value", async () => {
    const bootstrapHash = hashPassword(OLD_PASSWORD);
    const before = await bootFromPreset(bootstrapHash);
    const lost = await enroll(before.post, OLD_PASSWORD);
    await before.kestrel.stop();

    vi.stubEnv("KESTREL_RECOVERY_USERNAME", "owner");
    vi.stubEnv("KESTREL_RECOVERY_PASSWORD_HASH", hashPassword(NEW_PASSWORD));
    const logger = recordingLogger();
    const recovered = await bootFromPreset(bootstrapHash, logger);
    expect(logger.warnings.filter((line) => line.includes("recovery is set"))).toHaveLength(2);
    expect((await recovered.post("whoami", {}, { authorization: `Bearer ${lost.token}` })).status).toBe(401);
    expect((await recovered.post("login", { username: "owner", password: OLD_PASSWORD })).status).toBe(401);
    expect((await recovered.post("login", { username: "owner", password: NEW_PASSWORD })).code).toBe("SECOND_FACTOR_SETUP_REQUIRED");
    const renewed = await enroll(recovered.post, NEW_PASSWORD);
    await recovered.kestrel.stop();

    const again = await bootFromPreset(bootstrapHash);
    expect((await again.post("whoami", {}, { authorization: `Bearer ${renewed.token}` })).status).toBe(200);
    expect((await again.post("login", { username: "owner", password: NEW_PASSWORD })).code).toBe("SECOND_FACTOR_REQUIRED");
    await again.kestrel.stop();

    vi.stubEnv("KESTREL_RECOVERY_USERNAME", undefined);
    vi.stubEnv("KESTREL_RECOVERY_PASSWORD_HASH", undefined);
    const quiet = recordingLogger();
    const removed = await bootFromPreset(bootstrapHash, quiet);
    expect(quiet.warnings.filter((line) => line.includes("recovery"))).toEqual([]);
    expect((await removed.post("whoami", {}, { authorization: `Bearer ${renewed.token}` })).status).toBe(200);
    await removed.kestrel.stop();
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
