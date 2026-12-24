import { textOf } from "./text-of";

/** Whether this runtime's time-zone data knows `name`, such as `Europe/Berlin` or `UTC`. */
export function isKnownTimeZone(name: string): boolean {
  if (name.trim() === "") return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: name });
    return true;
  } catch {
    return false;
  }
}

/** The text of `runtimeConfig.public.kestrelTimeZone`; an empty string means that no site time zone is set. */
export function timeZoneSetting(value: unknown): string {
  return textOf(value ?? "").trim();
}
