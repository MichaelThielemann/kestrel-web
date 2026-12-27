import { parseStepArgument } from "@michaelthielemann/kestrel-contracts/helpers/step-argument";
import type { PresetSink } from "./checkPreset";
import { parsedConfigOf, valueOf } from "./module-config";

const DELIVERY_MODULE = "@michaelthielemann/kestrel-delivery-static";
const PAGE_STEPS: ReadonlySet<string> = new Set(["site.resolve", "site.resolveLinks", "site.route"]);

function fillsPages(step: string, routed: ReadonlySet<string>): boolean {
  const separator = step.indexOf(":");
  if (separator === -1 || !PAGE_STEPS.has(step.slice(0, separator))) return false;
  const { target, raw } = parseStepArgument(step.slice(separator + 1));
  return routed.has(target) && raw.fallback === "true";
}

/**
 * Reports what would fill the empty fields of a page from the default language: a step of a composed pipeline that
 * resolves one of the `routed` collections with `fallback=true`, and `fallback: true` of delivery-static.
 */
export function checkPageFallback(pipelines: Readonly<Record<string, readonly string[]>>, routed: readonly string[], modules: readonly { use: string; config?: unknown }[], sink: PresetSink): void {
  const collections = new Set(routed);
  for (const [name, steps] of Object.entries(pipelines)) {
    for (const step of steps) {
      if (!fillsPages(step, collections)) continue;
      sink.report({
        code: "preset/page-fallback",
        pipeline: name,
        message: `preset: "${name}" runs "${step}", which fills the empty fields of a translation from the default language, its noindex included, while a page holds only the values of its own language`,
        hint: "remove fallback=true from the step",
      });
    }
  }
  const delivery = parsedConfigOf(modules, DELIVERY_MODULE);
  if (delivery === undefined || valueOf(delivery, "fallback") !== true) return;
  sink.report({
    code: "preset/page-fallback",
    message: `preset: module "${DELIVERY_MODULE}" has fallback: true, which fills the empty fields of an exported translation from the default language, its noindex included, while a page holds only the values of its own language`,
    hint: "remove fallback from the config of delivery-static; fallback of a data file stays",
  });
}
