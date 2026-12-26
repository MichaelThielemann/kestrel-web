import { effectiveModuleConfig } from "@michaelthielemann/kestrel";
import { configSchema as authzRolesConfig } from "@michaelthielemann/kestrel-authz-roles";
import { configSchema as bulkDefaultConfig } from "@michaelthielemann/kestrel-bulk-default";
import { configSchema as deliveryStaticConfig } from "@michaelthielemann/kestrel-delivery-static";
import { configSchema as eventsQueueConfig } from "@michaelthielemann/kestrel-events-queue";
import { configSchema as referencesDefaultConfig } from "@michaelthielemann/kestrel-references-default";
import { configSchema as replicationSqliteConfig } from "@michaelthielemann/kestrel-replication-sqlite";
import { configSchema as revisionsDefaultConfig } from "@michaelthielemann/kestrel-revisions-default";
import { configSchema as siteDefaultConfig } from "@michaelthielemann/kestrel-site-default";
import { configSchema as transferDefaultConfig } from "@michaelthielemann/kestrel-transfer-default";
import { configSchema as workflowDefaultConfig } from "@michaelthielemann/kestrel-workflow-default/definitions";

interface ConfigSchema {
  safeParse(input: unknown): { success: true; data: unknown } | { success: false };
}

const CONFIG_SCHEMAS = {
  "@michaelthielemann/kestrel-authz-roles": authzRolesConfig,
  "@michaelthielemann/kestrel-bulk-default": bulkDefaultConfig,
  "@michaelthielemann/kestrel-delivery-static": deliveryStaticConfig,
  "@michaelthielemann/kestrel-events-queue": eventsQueueConfig,
  "@michaelthielemann/kestrel-references-default": referencesDefaultConfig,
  "@michaelthielemann/kestrel-replication-sqlite": replicationSqliteConfig,
  "@michaelthielemann/kestrel-revisions-default": revisionsDefaultConfig,
  "@michaelthielemann/kestrel-site-default": siteDefaultConfig,
  "@michaelthielemann/kestrel-transfer-default": transferDefaultConfig,
  "@michaelthielemann/kestrel-workflow-default": workflowDefaultConfig,
} as const satisfies Record<string, ConfigSchema>;

export type ReadModule = keyof typeof CONFIG_SCHEMAS;

/** A module entry's effective config as written, and as its module's `configSchema` parses it. */
export interface ParsedConfig {
  /** The effective config as written; `{}` when the entry has none or it is not an object. */
  raw: Readonly<Record<string, unknown>>;
  /** The config with the schema's defaults filled in; `undefined` when it does not parse, which the boot reports itself. */
  parsed: Readonly<Record<string, unknown>> | undefined;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * The config of the entry for `use` in `modules`, `undefined` without one. Never throws: a config that does not parse
 * (a hand-written entry still being put together) leaves `parsed` out and `raw` as it was written.
 */
export function parsedConfigOf(modules: readonly { use: string; config?: unknown }[], use: ReadModule): ParsedConfig | undefined {
  const entry = modules.find((candidate) => candidate.use === use);
  if (entry === undefined) return undefined;
  const effective = effectiveModuleConfig(entry);
  const result = CONFIG_SCHEMAS[use].safeParse(effective ?? {});
  const parsed: unknown = result.success ? result.data : undefined;
  return { raw: isRecord(effective) ? effective : {}, parsed: isRecord(parsed) ? parsed : undefined };
}

/** Whether the config as written names `key`, as opposed to the schema filling it with a default. */
export function isWritten(config: ParsedConfig, key: string): boolean {
  return key in config.raw;
}

/** The value of `key` from the parsed config, from the config as written when that does not parse. */
export function valueOf(config: ParsedConfig, key: string): unknown {
  return config.parsed === undefined ? config.raw[key] : config.parsed[key];
}
