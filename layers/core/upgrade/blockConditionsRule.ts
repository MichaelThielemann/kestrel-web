import { join } from "node:path";
import type { Finding, SourceRule } from "@michaelthielemann/kestrel-upgrade/plugin";
import { blockConditionProblems } from "../block-schema";
import { collectBlockSfcs, extractBlocks } from "../modules/blocks/scan";
import { docsAnchor } from "./ruleHelpers";

/**
 * A block prop whose `condition` the build refuses: a `regexp` that is not valid with the `u` flag, on any prop, or
 * a condition of a required prop that the block schema cannot state. One error per block and prop, from the same
 * check the build runs, so the findings appear even when the build of the project, and with it every later tier,
 * fails on them.
 */
export const blockConditionsRule: SourceRule = {
  id: "blocks/condition",
  since: "4.0.0",
  needs: "source",
  check(ctx) {
    const paths = collectBlockSfcs([ctx.root]);
    const blocks = extractBlocks(paths, (path) => ctx.readFile(path) ?? "", () => false, undefined, undefined, () => undefined, () => undefined);
    const byName = new Map(blocks.map((block, i) => [block.name, paths[i]]));
    return blockConditionProblems(blocks).map(
      (problem): Finding => ({
        id: `blocks/condition:${problem.block}.${problem.field}`,
        rule: "blocks/condition",
        severity: "error",
        tier: "source",
        where: { file: byName.get(problem.block) ?? join(ctx.root, "app", "blocks") },
        message: problem.message,
        suggestion: "rewrite the pattern so it is valid with the u flag (for example \\- outside a character class becomes -), or give the required prop a condition the block schema can state",
        fix: { kind: "manual" },
        docs: docsAnchor("blocks-condition"),
      }),
    );
  },
};
