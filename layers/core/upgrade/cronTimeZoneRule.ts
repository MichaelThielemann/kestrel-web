import type { Rule } from "@michaelthielemann/kestrel-upgrade/plugin";
import { checkPreset } from "../pipelines/checkPreset";
import { docsAnchor, presetOptionsCast } from "./ruleHelpers";

const RULE = "config/cron-time-zone";

interface CronTrigger {
  cron: string;
  pipeline: string;
}

function cronTriggers(triggers: readonly object[]): CronTrigger[] {
  return triggers.flatMap((trigger) => ("cron" in trigger && typeof trigger.cron === "string" && "pipeline" in trigger && typeof trigger.pipeline === "string" ? [{ cron: trigger.cron, pipeline: trigger.pipeline }] : []));
}

function dependsOnTheZone(expression: string): boolean {
  return expression.trim().split(/\s+/).slice(1).some((field) => field !== "*");
}

/**
 * A project's own cron triggers, those `definePreset()`'s `schedules` changes included, while its config names no
 * `cron.timezone`: they are read in the site time zone, so they move against a server in another zone.
 */
export const cronTimeZoneRule: Rule = {
  id: RULE,
  since: "4.0.0",
  check(ctx) {
    const { config } = ctx.project.input;
    if (config.cron?.timezone !== undefined) return [];
    const options = presetOptionsCast(ctx);
    const defaults = options === undefined ? [] : cronTriggers(checkPreset({ ...options, overrides: {}, schedules: {} }).preset.triggers);
    const own = cronTriggers(config.triggers).filter((trigger) => dependsOnTheZone(trigger.cron) && !defaults.some((known) => known.cron === trigger.cron && known.pipeline === trigger.pipeline));
    if (own.length === 0) return [];
    const list = own.map((trigger) => `"${trigger.cron}" (${trigger.pipeline})`).join(", ");
    return [
      {
        id: RULE,
        rule: RULE,
        severity: "warning",
        tier: "source",
        where: {},
        message: `with a site time zone (public.kestrelTimeZone) these cron triggers are read in it, where 3.x read them in the time zone of the server: ${list}. They move by the difference, for Europe/Berlin on a server in UTC to one hour earlier in winter and two in summer. In a zone with daylight saving time, a time in the hour the clock skips does not run that day and a time in the repeated hour runs twice; in Europe/Berlin both lie between 02:00 and 03:00`,
        suggestion: 'check each time against the site time zone and move one that falls into the clock change; cron: { timezone: "UTC" } in kestrel.config.ts keeps every schedule on UTC',
        fix: { kind: "manual" },
        docs: docsAnchor("config-cron-time-zone"),
      },
    ];
  },
};
