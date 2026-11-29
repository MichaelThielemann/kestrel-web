import { isKnownTimeZone, timeZoneSetting } from "../../time-zone";
import type { DatetimeFieldOptions } from "./field-factories";

/**
 * The site time zone from `runtimeConfig.public.kestrelTimeZone` (`NUXT_PUBLIC_KESTREL_TIME_ZONE`): `unset` for an
 * empty value, `set` with its name, or `unknown` with its name when this runtime's time-zone data does not know it.
 */
export type SiteTimeZone = { state: "unset" } | { state: "set"; name: string } | { state: "unknown"; name: string };

const reported = new Set<string>();

/** Reads the site time zone; a name this runtime does not know is reported once with `console.error`. */
export function siteTimeZone(): SiteTimeZone {
  const name = timeZoneSetting(useRuntimeConfig().public.kestrelTimeZone);
  if (name === "") return { state: "unset" };
  if (isKnownTimeZone(name)) return { state: "set", name };
  if (!reported.has(name)) {
    reported.add(name);
    console.error(`kestrel: the site time zone ${JSON.stringify(name)} (runtimeConfig.public.kestrelTimeZone) is unknown to this runtime; field dates are formatted in UTC and the admin's date fields take no input`);
  }
  return { state: "unknown", name };
}

const FORMATS: Record<NonNullable<DatetimeFieldOptions["precision"]>, Intl.DateTimeFormatOptions> = {
  date: { dateStyle: "medium" },
  datetime: { dateStyle: "medium", timeStyle: "short" },
  time: { timeStyle: "short" },
};

function formatter(locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  try {
    return new Intl.DateTimeFormat(locale, options);
  } catch {
    return new Intl.DateTimeFormat("en", options);
  }
}

/**
 * A `datetimeField` value written in `locale` and in the site time zone, so that the server render, a static export
 * and the browser show the same day and time. Without a site time zone, or with one this runtime does not know, it
 * formats in UTC. `options` replace the default format of the precision except for `timeZone`. A value that is not a
 * finite number gives an empty string.
 */
export function formatFieldDate(ms: unknown, locale: string, precision: NonNullable<DatetimeFieldOptions["precision"]> = "datetime", options?: Intl.DateTimeFormatOptions): string {
  if (typeof ms !== "number" || !Number.isFinite(ms)) return "";
  const zone = siteTimeZone();
  return formatter(locale, { ...(options ?? FORMATS[precision]), timeZone: zone.state === "set" ? zone.name : "UTC" }).format(ms);
}
