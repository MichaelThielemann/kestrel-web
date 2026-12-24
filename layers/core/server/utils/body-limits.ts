import { textOf } from "../../text-of";

/** The request body limits the layer hands to the HTTP handler; a member that is absent keeps Kestrel's default. */
export interface BodyLimits {
  maxJsonBodyBytes?: number;
  jsonBodyReadTimeoutMs?: number;
}

function wholeNumber(name: string, variable: string, value: unknown): number | undefined {
  const text = textOf(value ?? "").trim();
  const parsed = text === "" ? 0 : Number(text);
  if (!Number.isSafeInteger(parsed) || parsed < 0) throw new Error(`limits: ${name} (${variable}) must be a whole number, 0 or more, got ${JSON.stringify(value)}`);
  return parsed === 0 ? undefined : parsed;
}

/** The limits of `runtimeConfig.kestrel.limits`: `0` or an empty value leaves Kestrel's default (1 MiB, 30 s) in place; anything but a whole number stops the start. */
export function bodyLimits(limits: { maxJsonBodyBytes?: unknown; jsonBodyReadTimeoutMs?: unknown } | undefined): BodyLimits {
  const maxJsonBodyBytes = wholeNumber("maxJsonBodyBytes", "NUXT_KESTREL_LIMITS_MAX_JSON_BODY_BYTES", limits?.maxJsonBodyBytes);
  const jsonBodyReadTimeoutMs = wholeNumber("jsonBodyReadTimeoutMs", "NUXT_KESTREL_LIMITS_JSON_BODY_READ_TIMEOUT_MS", limits?.jsonBodyReadTimeoutMs);
  return { ...(maxJsonBodyBytes === undefined ? {} : { maxJsonBodyBytes }), ...(jsonBodyReadTimeoutMs === undefined ? {} : { jsonBodyReadTimeoutMs }) };
}
