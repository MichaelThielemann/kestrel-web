import { createHash } from "node:crypto";
import { isBinaryResult } from "@michaelthielemann/kestrel";
import { boundaryCast } from "@michaelthielemann/kestrel/cast";
import type { BootedPreset } from "./boot-preset";

type Values = Record<string, unknown>;
type Input = Partial<Parameters<BootedPreset["kestrel"]["run"]>[1]>;

/** Moves content between sites through the transfer pipelines of a booted preset with the `eventsQueue` and `transfer` features. */
export interface SiteTransfer {
  /** The file of an export of the collections in `content`. */
  exported(content: readonly string[]): Promise<Uint8Array>;
  /** Imports `file` over the entries that exist and answers the report as text. */
  imported(file: Uint8Array): Promise<string>;
}

/** The transfer of the preset `site` answers, which may boot again between two calls, signed in with `headers`. */
export function siteTransfer(site: () => { preset: BootedPreset; headers: Record<string, string> }): SiteTransfer {
  const answer = (pipeline: string, input: Input) => site().preset.kestrel.run(pipeline, { trigger: { kind: "http", name: pipeline }, headers: site().headers, ...input });
  const run = async (pipeline: string, input: Input = {}): Promise<Values> => {
    const { status, error, result } = await answer(pipeline, { query: { locale: "de" }, ...input });
    if (status !== 200) throw new Error(`expected ${pipeline} to answer 200, got ${status} ${error ?? ""}`);
    return boundaryCast<Values>(result ?? {}, "host");
  };
  const until = async (pipeline: string, id: string, phase: string): Promise<void> => {
    const deadline = Date.now() + 30_000;
    for (;;) {
      await site().preset.kestrel.run("advanceTransfers", { trigger: { kind: "cron", name: "advanceTransfers" } });
      const current = String((await run(pipeline, { params: { id } })).phase);
      if (current === phase) return;
      if (current === "failed" || Date.now() > deadline) throw new Error(`expected ${pipeline} to reach ${phase}, it is ${current}`);
      await new Promise((done) => setTimeout(done, 50));
    }
  };

  return {
    async exported(content) {
      const id = String((await run("startTransferExport", { body: { content } })).id);
      await until("readTransferExport", id, "finished");
      const part = await answer("downloadTransferExport", { params: { id }, payload: { part: 0 }, query: { part: "0" } });
      if (!isBinaryResult(part.result)) throw new Error(`expected the export part, got ${part.status} ${part.error ?? ""}`);
      return part.result.data;
    },
    async imported(file) {
      const id = String((await run("createTransferUpload", { body: { size: file.length, sha256: createHash("sha256").update(file).digest("hex") } })).id);
      await run("uploadTransferPart", { params: { id }, payload: { part: "0" }, body: { part: "0" }, files: [{ field: "file", filename: "site.zip", contentType: "application/zip", data: file }] });
      await run("stageTransfer", { params: { id } });
      await run("checkTransferJob", { params: { id }, body: { mode: "migration" } });
      await until("readTransferJob", id, "checked");
      await run("confirmTransferJob", { params: { id }, body: { conflictMode: "overwrite" } });
      await until("readTransferJob", id, "finished");
      return JSON.stringify(await run("readTransferReport", { params: { id } }));
    },
  };
}
