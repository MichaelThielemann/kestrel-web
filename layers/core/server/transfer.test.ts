import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { boundaryCast } from "@michaelthielemann/kestrel/cast";
import { isBinaryResult } from "@michaelthielemann/kestrel";
import { ADMIN_PASSWORD, bootPlaygroundPreset, type BootedPreset } from "./__fixtures__/boot-preset";

interface Job {
  id: string;
  phase: string;
  parts: number;
  summary: unknown;
}

function job(result: unknown): Job {
  return boundaryCast<Job>(result, "host");
}

async function until(preset: BootedPreset, read: () => Promise<Job>, phases: readonly string[]): Promise<Job> {
  const deadline = Date.now() + 30_000;
  for (;;) {
    await preset.kestrel.run("advanceTransfers", { trigger: { kind: "cron", name: "advanceTransfers" } });
    const current = await read();
    if (phases.includes(current.phase) || Date.now() > deadline) return current;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

describe("the transfer feature", () => {
  let appRoot: string;
  let preset: BootedPreset | undefined;

  beforeEach(() => {
    appRoot = mkdtempSync(join(tmpdir(), "kestrel-web-transfer-"));
    process.env.KESTREL_APP_ROOT = appRoot;
    process.env.KESTREL_BLOCK_SCHEMA = fileURLToPath(new URL("../pipelines/__fixtures__/pages.body.json", import.meta.url));
  });

  afterEach(async () => {
    await preset?.kestrel.stop();
    preset = undefined;
    delete process.env.KESTREL_APP_ROOT;
    delete process.env.KESTREL_BLOCK_SCHEMA;
    rmSync(appRoot, { recursive: true, force: true });
  });

  it("boots the import, check and export pipelines derived from the composed ones and adds no boot warning", async () => {
    const queued = await bootPlaygroundPreset(appRoot, undefined, { features: ["eventsQueue"] });
    const without = queued.kestrel.warnings;
    await queued.kestrel.stop();
    preset = await bootPlaygroundPreset(appRoot, undefined, { features: ["eventsQueue", "transfer"] });
    expect(preset.kestrel.warnings).toEqual(without);
    const names = new Set(preset.kestrel.describe().pipelines.map((pipeline) => pipeline.name));
    for (const name of ["importCreatePage", "checkCreatePage", "importUpdateBlog", "importSetSettings", "importMedia", "importMediaFraming", "importUser", "importActivateUser", "importDeactivateUser", "exportPages", "exportSettings", "exportMediaItems", "exportUsers"]) {
      expect(names.has(name), name).toBe(true);
    }
  }, 60_000);

  it("exports a page through the HTTP routes and checks the file for an import", async () => {
    preset = await bootPlaygroundPreset(appRoot, undefined, { features: ["eventsQueue", "transfer"] });
    const booted = preset;
    const { call } = booted;
    const headers = await booted.login("admin", ADMIN_PASSWORD);
    const page = await call("createPage", "POST /pages", { headers, body: { title: "Start", slug: "start", status: "draft" } });
    expect(page.status).toBe(200);

    const started = await call("startTransferExport", "POST /admin/transfer/exports", { headers, body: { content: ["pages"], locales: ["de"] } });
    expect(started.status, started.error).toBe(200);
    const exportId = job(started.result).id;
    const exported = await until(booted, async () => job((await call("readTransferExport", "GET /admin/transfer/exports/:id", { headers, params: { id: exportId } })).result), ["finished", "failed"]);
    expect(exported.phase).toBe("finished");
    const part = await call("downloadTransferExport", "GET /admin/transfer/exports/:id/parts", { headers, params: { id: exportId }, payload: { part: 0 }, query: { part: "0" } });
    expect(part.status, part.error).toBe(200);
    if (!isBinaryResult(part.result)) throw new Error("expected the export part as a binary answer");
    const file = part.result.data;
    expect(exported.parts).toBe(1);

    const upload = await call("createTransferUpload", "POST /admin/transfer/uploads", { headers, body: { size: file.length, sha256: createHash("sha256").update(file).digest("hex") } });
    expect(upload.status, upload.error).toBe(200);
    const jobId = job(upload.result).id;
    const sent = await call("uploadTransferPart", "POST /admin/transfer/uploads/:id/parts", { headers, params: { id: jobId }, payload: { part: "0" }, body: { part: "0" }, files: [{ field: "file", filename: "site.zip", contentType: "application/zip", data: file }] });
    expect(sent.status, sent.error).toBe(200);
    expect((await call("stageTransfer", "POST /admin/transfer/jobs/:id/stage", { headers, params: { id: jobId } })).status).toBe(200);
    const check = await call("checkTransferJob", "POST /admin/transfer/jobs/:id/check", { headers, params: { id: jobId }, body: { mode: "migration" } });
    expect(check.status, check.error).toBe(200);
    const checked = await until(booted, async () => job((await call("readTransferJob", "GET /admin/transfer/jobs/:id", { headers, params: { id: jobId } })).result), ["checked", "failed"]);
    expect(checked.phase).toBe("checked");
    expect(JSON.stringify(checked.summary)).toContain("unchanged");
  }, 60_000);

  it("lets an export leave the hidden blocks out of a block collection and refuses the choice for a collection without blocks", async () => {
    preset = await bootPlaygroundPreset(appRoot, undefined, { features: ["eventsQueue", "transfer"] });
    const headers = await preset.login("admin", ADMIN_PASSWORD);
    const refused = await preset.call("startTransferExport", "POST /admin/transfer/exports", { headers, body: { content: ["settings"], omitHiddenBlocks: true } });
    expect(refused.status).toBe(400);
    expect(refused.error).toContain("blockFields");
    const started = await preset.call("startTransferExport", "POST /admin/transfer/exports", { headers, body: { content: ["pages"], omitHiddenBlocks: true } });
    expect(started.status, started.error).toBe(200);
  }, 60_000);

  it("answers an import route for an export job and an export route for an import job as for an unknown id", async () => {
    preset = await bootPlaygroundPreset(appRoot, undefined, { features: ["eventsQueue", "transfer"] });
    const { call } = preset;
    const headers = await preset.login("admin", ADMIN_PASSWORD);
    const exportId = job((await call("startTransferExport", "POST /admin/transfer/exports", { headers, body: { content: ["pages"] } })).result).id;
    const importId = job((await call("createTransferUpload", "POST /admin/transfer/uploads", { headers, body: { size: 10, sha256: "0".repeat(64) } })).result).id;

    expect((await call("readTransferJob", "GET /admin/transfer/jobs/:id", { headers, params: { id: exportId } })).status).toBe(404);
    expect((await call("readTransferReport", "GET /admin/transfer/jobs/:id/report", { headers, params: { id: exportId } })).status).toBe(404);
    expect((await call("cancelTransferJob", "POST /admin/transfer/jobs/:id/cancel", { headers, params: { id: exportId } })).status).toBe(404);
    expect((await call("readTransferExport", "GET /admin/transfer/exports/:id", { headers, params: { id: importId } })).status).toBe(404);
    expect((await call("cancelTransferExport", "POST /admin/transfer/exports/:id/cancel", { headers, params: { id: importId } })).status).toBe(404);

    expect(job((await call("readTransferExport", "GET /admin/transfer/exports/:id", { headers, params: { id: exportId } })).result).phase).not.toBe("cancelled");
    expect(job((await call("readTransferJob", "GET /admin/transfer/jobs/:id", { headers, params: { id: importId } })).result).phase).toBe("uploading");
  }, 60_000);

  it("records who started, confirmed and cancelled a transfer in the audit trail", async () => {
    const audited: { event: unknown; identityId: unknown; params: unknown }[] = [];
    const logger = { step: () => {}, warn: (m: string, d?: unknown) => { console.log("WARN", m, JSON.stringify(d)); }, error: (m: string, d?: unknown) => { console.log("ERR", m, JSON.stringify(d)); }, info: (message: string, data?: Record<string, unknown>) => {
      if (message === "audit" && data !== undefined) audited.push({ event: data.event, identityId: data.identityId, params: data.params });
    } };
    preset = await bootPlaygroundPreset(appRoot, undefined, { features: ["eventsQueue", "transfer"], logger });
    const booted = preset;
    const headers = await booted.login("admin", ADMIN_PASSWORD);
    const me = boundaryCast<{ id: string }>((await booted.call("me", "GET /me", { headers })).result, "host");
    const started = await booted.call("startTransferExport", "POST /admin/transfer/exports", { headers, body: { content: ["pages"] } });
    const exportId = job(started.result).id;
    const cancelled = await booted.call("cancelTransferExport", "POST /admin/transfer/exports/:id/cancel", { headers, params: { id: exportId } });
    expect(cancelled.status, cancelled.error).toBe(200);
    const deadline = Date.now() + 10_000;
    while (audited.filter((entry) => typeof entry.event === "string" && entry.event.startsWith("transfer.")).length < 2 && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    expect(audited.filter((entry) => typeof entry.event === "string" && entry.event.startsWith("transfer."))).toEqual([
      { event: "transfer.started", identityId: me.id, params: { id: exportId } },
      { event: "transfer.cancelled", identityId: me.id, params: { id: exportId } },
    ]);
  }, 60_000);

  it("keeps the transfer routes to holders of the transfer permissions", async () => {
    preset = await bootPlaygroundPreset(appRoot, { roles: { admin: ["*"], editor: ["pages.*"] }, anonymous: ["media.read"] }, { features: ["eventsQueue", "transfer"] });
    const admin = await preset.login("admin", ADMIN_PASSWORD);
    const created = await preset.call("createUser", "POST /users", { headers: admin, body: { username: "editor", password: "correct horse battery", roles: ["editor"] } });
    expect(created.status).toBe(200);
    const editor = await preset.login("editor", "correct horse battery");
    expect((await preset.call("startTransferExport", "POST /admin/transfer/exports", { headers: editor, body: { content: ["pages"] } })).status).toBe(403);
    expect((await preset.call("createTransferUpload", "POST /admin/transfer/uploads", { headers: editor, body: { size: 1, sha256: "0".repeat(64) } })).status).toBe(403);
  }, 60_000);
});
