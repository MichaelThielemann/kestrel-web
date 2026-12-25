import type { StepsOf } from "@michaelthielemann/kestrel/catalogue";
import type { ModuleDefinition } from "@michaelthielemann/kestrel/defineModule";
import optionalModules from "#kestrel/optional-modules";
import auditPersistence from "@michaelthielemann/kestrel-audit-persistence";
import authnMulti from "@michaelthielemann/kestrel-authn-multi";
import authnSingle from "@michaelthielemann/kestrel-authn-single";
import authzRoles from "@michaelthielemann/kestrel-authz-roles";
import backupBlobstore from "@michaelthielemann/kestrel-backup-blobstore";
import blobstoreFilesystem from "@michaelthielemann/kestrel-blobstore-filesystem";
import blobstoreS3 from "@michaelthielemann/kestrel-blobstore-s3";
import bulkDefault from "@michaelthielemann/kestrel-bulk-default";
import contentDefault from "@michaelthielemann/kestrel-content-default";
import deliveryStatic from "@michaelthielemann/kestrel-delivery-static";
import eventsDirect from "@michaelthielemann/kestrel-events-direct";
import eventsInmemory from "@michaelthielemann/kestrel-events-inmemory";
import eventsQueue from "@michaelthielemann/kestrel-events-queue";
import imagesDefault from "@michaelthielemann/kestrel-images-default";
import inboxDefault from "@michaelthielemann/kestrel-inbox-default";
import linksDefault from "@michaelthielemann/kestrel-links-default";
import mediaDefault from "@michaelthielemann/kestrel-media-default";
import mfaTotp from "@michaelthielemann/kestrel-mfa-totp";
import migrationsDefault from "@michaelthielemann/kestrel-migrations-default";
import persistenceSqlite from "@michaelthielemann/kestrel-persistence-sqlite";
import presenceMemory from "@michaelthielemann/kestrel-presence-memory";
import ratelimitMemory from "@michaelthielemann/kestrel-ratelimit-memory";
import redirectsDefault from "@michaelthielemann/kestrel-redirects-default";
import referencesDefault from "@michaelthielemann/kestrel-references-default";
import rendererNuxt from "@michaelthielemann/kestrel-renderer-nuxt";
import replicationSqlite from "@michaelthielemann/kestrel-replication-sqlite";
import revisionsDefault from "@michaelthielemann/kestrel-revisions-default";
import sanitizeSvg from "@michaelthielemann/kestrel-sanitize-svg";
import siteDefault from "@michaelthielemann/kestrel-site-default";
import transferDefault from "@michaelthielemann/kestrel-transfer-default";
import validateJsonschema from "@michaelthielemann/kestrel-validate-jsonschema";
import workflowDefault from "@michaelthielemann/kestrel-workflow-default";

export const moduleRegistry = {
  "@michaelthielemann/kestrel-audit-persistence": auditPersistence,
  "@michaelthielemann/kestrel-authn-multi": authnMulti,
  "@michaelthielemann/kestrel-authn-single": authnSingle,
  "@michaelthielemann/kestrel-authz-roles": authzRoles,
  "@michaelthielemann/kestrel-backup-blobstore": backupBlobstore,
  "@michaelthielemann/kestrel-blobstore-filesystem": blobstoreFilesystem,
  "@michaelthielemann/kestrel-blobstore-s3": blobstoreS3,
  "@michaelthielemann/kestrel-bulk-default": bulkDefault,
  "@michaelthielemann/kestrel-content-default": contentDefault,
  "@michaelthielemann/kestrel-delivery-static": deliveryStatic,
  "@michaelthielemann/kestrel-events-direct": eventsDirect,
  "@michaelthielemann/kestrel-events-inmemory": eventsInmemory,
  "@michaelthielemann/kestrel-events-queue": eventsQueue,
  "@michaelthielemann/kestrel-images-default": imagesDefault,
  "@michaelthielemann/kestrel-inbox-default": inboxDefault,
  "@michaelthielemann/kestrel-links-default": linksDefault,
  "@michaelthielemann/kestrel-media-default": mediaDefault,
  "@michaelthielemann/kestrel-mfa-totp": mfaTotp,
  "@michaelthielemann/kestrel-migrations-default": migrationsDefault,
  "@michaelthielemann/kestrel-persistence-sqlite": persistenceSqlite,
  "@michaelthielemann/kestrel-presence-memory": presenceMemory,
  "@michaelthielemann/kestrel-ratelimit-memory": ratelimitMemory,
  "@michaelthielemann/kestrel-redirects-default": redirectsDefault,
  "@michaelthielemann/kestrel-references-default": referencesDefault,
  "@michaelthielemann/kestrel-renderer-nuxt": rendererNuxt,
  "@michaelthielemann/kestrel-replication-sqlite": replicationSqlite,
  "@michaelthielemann/kestrel-revisions-default": revisionsDefault,
  "@michaelthielemann/kestrel-sanitize-svg": sanitizeSvg,
  "@michaelthielemann/kestrel-site-default": siteDefault,
  "@michaelthielemann/kestrel-transfer-default": transferDefault,
  "@michaelthielemann/kestrel-validate-jsonschema": validateJsonschema,
  "@michaelthielemann/kestrel-workflow-default": workflowDefault,
} as const satisfies Record<string, ModuleDefinition>;

export type OptionalStep = "insights.readLoad" | "insights.readManifest" | "insights.readStats";

export type PresetStep = StepsOf<(typeof moduleRegistry)[keyof typeof moduleRegistry]> | OptionalStep;

const registry: Record<string, ModuleDefinition> = { ...moduleRegistry, ...optionalModules };

/** The module implementations of the `config.modules` entries, keyed by each entry's `use`, the shape `boot()` takes as `modules`. An implementation in `extra` wins over the layer's own for the same `use`. */
export function presetModules(modules: readonly { use: string; config?: unknown }[], extra: Record<string, ModuleDefinition> = {}): Record<string, ModuleDefinition> {
  const loaded: Record<string, ModuleDefinition> = {};
  for (const entry of modules) {
    const impl = extra[entry.use] ?? registry[entry.use];
    if (!impl) throw new Error(`presetModules: no standard module implementation for "${entry.use}" — pass it via the "extra" argument of presetModules() in kestrel.modules.ts`);
    loaded[entry.use] = impl;
  }
  return loaded;
}
