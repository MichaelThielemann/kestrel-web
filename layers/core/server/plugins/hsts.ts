/** The `Strict-Transport-Security` value for `runtimeConfig.kestrel.hstsMaxAge`, or `undefined` for `0`, which sends no header. */
export function hstsHeader(maxAge: unknown): string | undefined {
  const text = String(maxAge ?? "").trim();
  const seconds = text === "" ? 0 : Number(text);
  if (!Number.isSafeInteger(seconds) || seconds < 0) throw new Error(`hsts: hstsMaxAge (NUXT_KESTREL_HSTS_MAX_AGE) must be a whole number of seconds, 0 or more, got ${JSON.stringify(maxAge)}`);
  return seconds === 0 ? undefined : `max-age=${seconds}`;
}

export default defineNitroPlugin((nitro) => {
  const header = hstsHeader(useRuntimeConfig().kestrel.hstsMaxAge);
  if (header === undefined) return;
  nitro.hooks.hook("request", (event) => {
    setResponseHeader(event, "strict-transport-security", header);
  });
});
