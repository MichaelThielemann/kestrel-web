import { textOf } from "./text-of";

/** Whether `name` is an IANA time zone of this runtime, such as `Europe/Berlin` or `UTC`; a fixed offset such as `+01:00` is none. */
export function isKnownTimeZone(name: string): boolean {
  if (name.trim() === "") return false;
  try {
    return !/^[+-]/.test(new Intl.DateTimeFormat("en-US", { timeZone: name }).resolvedOptions().timeZone);
  } catch {
    return false;
  }
}

/** The text of `runtimeConfig.public.kestrelTimeZone`; an empty string means that no site time zone is set. */
export function timeZoneSetting(value: unknown): string {
  return textOf(value ?? "").trim();
}
