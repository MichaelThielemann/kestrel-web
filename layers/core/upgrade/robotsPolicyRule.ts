import { effectiveModuleConfig } from "@michaelthielemann/kestrel";
import type { Finding, Rule } from "@michaelthielemann/kestrel-upgrade/plugin";
import { docsAnchor } from "./ruleHelpers";

const RULE = "preset/robots-policy";
const DELIVERY_STATIC_MODULE = "@michaelthielemann/kestrel-delivery-static";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * A `kestrel-delivery-static` entry that writes robots.txt (its `robots` is not `false`) without a `robots.policy` in
 * any layer: written by hand, or built by `presetModuleConfig()` with an `overrides` entry that replaces `robots`
 * without a policy. The module then decides by the `NODE_ENV` of the running process and never reads
 * `KESTREL_ROBOTS_POLICY`, so a staging server started in production mode lets crawlers in. A preset entry whose
 * policy comes from the variable is left alone.
 */
export const robotsPolicyRule: Rule = {
  id: RULE,
  since: "4.0.0",
  check(ctx) {
    const entry = ctx.project.input.config.modules.find((candidate) => candidate.use === DELIVERY_STATIC_MODULE);
    if (entry === undefined) return [];
    const config = effectiveModuleConfig(entry);
    if (!isRecord(config) || config.robots === false) return [];
    if (isRecord(config.robots) && config.robots.policy !== undefined) return [];
    const finding: Finding = {
      id: RULE,
      rule: RULE,
      severity: "warning",
      tier: "source",
      where: { module: DELIVERY_STATIC_MODULE, file: ctx.project.configFile },
      message: `${DELIVERY_STATIC_MODULE} sets no robots.policy, so robots.txt allows crawlers whenever the server runs with NODE_ENV=production, a staging server included, and KESTREL_ROBOTS_POLICY is not read`,
      suggestion: 'set robots: { policy: envRobots().policy ?? "allow" } on the entry, so KESTREL_ROBOTS_POLICY decides per server and "allow" is the live site\'s fallback',
      fix: { kind: "manual" },
      docs: docsAnchor("preset-robots-policy"),
    };
    return [finding];
  },
};
