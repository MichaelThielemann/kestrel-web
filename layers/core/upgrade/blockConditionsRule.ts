import { join, relative } from "node:path";
import type { Finding, SourceRule, SourceRuleContext } from "@michaelthielemann/kestrel-upgrade/plugin";
import { blockConditionProblems, blockZoneFieldProblems } from "../block-schema";
import { collectBlockSfcs, extractBlocks } from "../modules/blocks/scan";
import { isRecord } from "../pipelines/module-config";
import { rowGapSchema } from "../row-gaps";
import { nuxtLayerRoots } from "./layerRoots";
import { loadSharedCollectionsUi } from "./load";
import { docsAnchor } from "./ruleHelpers";

const RULE = "blocks/condition";
const DOCS = docsAnchor("blocks-condition");

async function layerRoots(root: string): Promise<{ roots: string[]; problem?: string }> {
  try {
    return { roots: await nuxtLayerRoots(root) };
  } catch (error) {
    return { roots: [root], problem: error instanceof Error ? error.message : String(error) };
  }
}

function finding(id: string, file: string, message: string, suggestion: string): Finding {
  return { id: `${RULE}:${id}`, rule: RULE, severity: "error", tier: "source", where: { file }, message, suggestion, fix: { kind: "manual" }, docs: DOCS };
}

async function repeaterRowFindings(root: string): Promise<Finding[]> {
  const file = join(root, "shared", "collections-ui.ts");
  const collections: Record<string, unknown> = await loadSharedCollectionsUi(root);
  return Object.entries(collections).flatMap(([collection, ui]) => {
    const overrides = isRecord(ui) ? ui.fieldOverrides : undefined;
    if (!isRecord(overrides)) return [];
    return Object.entries(overrides).flatMap(([field, override]) => {
      if (!isRecord(override) || override.type !== "repeater" || !isRecord(override.options)) return [];
      try {
        rowGapSchema(override.options.fields, `${collection}.${field}`);
        return [];
      } catch (error) {
        return [finding(`collectionsUi.${collection}.${field}`, file, error instanceof Error ? error.message : String(error), "write the pattern of the required row field without look-around and back-references, or make the row field optional")];
      }
    });
  });
}

async function check(ctx: SourceRuleContext): Promise<Finding[]> {
  const findings: Finding[] = [];
  const { roots, problem } = await layerRoots(ctx.root);
  if (problem !== undefined) {
    findings.push({ ...finding("layers", ctx.root, `the Nuxt layers of the project could not be read, so only its own blocks were checked: ${problem}`, "fix nuxt.config.ts so it loads, then run check again"), severity: "warning" });
  }
  for (const path of collectBlockSfcs(roots)) {
    const file = relative(ctx.root, path);
    let blocks;
    try {
      blocks = extractBlocks([path], (p) => ctx.readFile(p) ?? "", () => false, undefined, undefined, () => undefined, () => undefined);
    } catch (error) {
      findings.push(finding(file, path, `${file} could not be read as a block, so its conditions were not checked: ${error instanceof Error ? error.message : String(error)}`, "fix the block so the build can read it, then run check again"));
      continue;
    }
    for (const item of blockConditionProblems(blocks)) {
      findings.push(finding(`${item.block}.${item.field}`, path, item.message, "rewrite the pattern so it is valid with the u flag (for example \\- outside a character class becomes -), write the condition in the condition shape, write the pattern of a required prop without look-around and back-references, or give the required prop a condition the block schema can state"));
    }
    for (const item of blockZoneFieldProblems(blocks)) {
      findings.push({ ...finding(`${item.code}:${item.block}.${item.field}`, path, item.message, "name a timeZoneField prop of the same block or repeater row in zoneField, or drop the option") });
    }
  }
  findings.push(...(await repeaterRowFindings(ctx.root)));
  return findings;
}

/**
 * A block prop whose `condition` the build refuses: one the admin cannot evaluate (not of the condition shape, or a
 * `regexp` that is not valid with the `u` flag), on any prop, or a condition of a required prop that the block
 * schema cannot state, and a `zoneField` that names no time zone field of its block. It runs the build's own check over the blocks of every Nuxt layer of the project, one error
 * per block and prop, and a block file that cannot be read as a block is an error of its own. Being a source rule,
 * it reports even when `nuxt prepare`, and with it every later tier, fails on these blocks. A required row field of a
 * repeater in `shared/collections-ui.ts` whose condition the start refuses is an error too, one per repeater.
 */
export const blockConditionsRule: SourceRule = {
  id: RULE,
  since: "4.0.0",
  needs: "source",
  check,
};

