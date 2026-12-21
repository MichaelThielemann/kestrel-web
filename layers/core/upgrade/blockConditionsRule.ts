import { relative } from "node:path";
import { loadNuxtConfig } from "@nuxt/kit";
import type { Finding, SourceRule, SourceRuleContext } from "@michaelthielemann/kestrel-upgrade/plugin";
import { blockConditionProblems, blockZoneFieldProblems } from "../block-schema";
import { collectBlockSfcs, extractBlocks } from "../modules/blocks/scan";
import { docsAnchor } from "./ruleHelpers";

const RULE = "blocks/condition";
const DOCS = docsAnchor("blocks-condition");

async function layerRoots(root: string): Promise<{ roots: string[]; problem?: string }> {
  try {
    const options = await loadNuxtConfig({ cwd: root });
    const roots = options._layers.map((layer) => layer.cwd);
    return { roots: roots.length > 0 ? roots : [root] };
  } catch (error) {
    return { roots: [root], problem: error instanceof Error ? error.message : String(error) };
  }
}

function finding(id: string, file: string, message: string, suggestion: string): Finding {
  return { id: `${RULE}:${id}`, rule: RULE, severity: "error", tier: "source", where: { file }, message, suggestion, fix: { kind: "manual" }, docs: DOCS };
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
      findings.push(finding(`${item.block}.${item.field}`, path, item.message, "rewrite the pattern so it is valid with the u flag (for example \\- outside a character class becomes -), write the condition in the condition shape, or give the required prop a condition the block schema can state"));
    }
    for (const item of blockZoneFieldProblems(blocks)) {
      findings.push({ ...finding(`${item.code}:${item.block}.${item.field}`, path, item.message, "name a timeZoneField prop of the same block or repeater row in zoneField, or drop the option"), rule: item.code });
    }
  }
  return findings;
}

/**
 * A block prop whose `condition` the build refuses: one the admin cannot evaluate (not of the condition shape, or a
 * `regexp` that is not valid with the `u` flag), on any prop, or a condition of a required prop that the block
 * schema cannot state, and a `zoneField` that names no time zone field of its block. It runs the build's own check over the blocks of every Nuxt layer of the project, one error
 * per block and prop, and a block file that cannot be read as a block is an error of its own. Being a source rule,
 * it reports even when `nuxt prepare`, and with it every later tier, fails on these blocks.
 */
export const blockConditionsRule: SourceRule = {
  id: RULE,
  since: "4.0.0",
  needs: "source",
  check,
};

