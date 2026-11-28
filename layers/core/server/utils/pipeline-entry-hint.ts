import { KestrelBootError } from "@michaelthielemann/kestrel";

const UNKNOWN_TRIGGER_PIPELINE = "unknown-trigger-pipeline";
const CORE = "kestrel";

const HINT =
  "a pipeline of your own belongs in pipelines/index.ts, which exports it as `pipelines` next to the preset's (`export const pipelines = [...preset.pipelines, yourPipeline]`); the layer loads no other file under pipelines/, and it reads pipelines/index.ts once at startup, so restart the server after creating it";

/** The fix for a trigger on a pipeline the project never loaded, `undefined` for any other boot problem. */
export function pipelineEntryHint(owner: string, code: string | undefined): string | undefined {
  return owner === CORE && code === UNKNOWN_TRIGGER_PIPELINE ? HINT : undefined;
}

/** The boot error with `pipelineEntryHint()` appended when it has one, any other error unchanged. */
export function withPipelineEntryHint(err: unknown): unknown {
  if (!(err instanceof KestrelBootError)) return err;
  const hint = pipelineEntryHint(err.module, err.code);
  return hint === undefined ? err : new KestrelBootError(err.module, `${err.reason}\n  ${hint}`, err.code);
}
