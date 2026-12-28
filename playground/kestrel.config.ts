import { resolve } from "node:path";
import { defineConfig } from "@michaelthielemann/kestrel/defineConfig";
import { envStepLog, kestrelDataDir } from "#kestrel/config";
import { definePreset, presetModuleConfig } from "#kestrel/pipelines";
import type { PresetPipelineChanges, WorkflowEntry } from "#kestrel/pipelines";
import { contentModel, contentTypes, features as modelFeatures, homeSlug, prefixPrimary } from "./shared/model";
import collectionsUi from "./shared/collections-ui";
import fieldTypes from "./shared/field-types";
import data from "./shared/data";
import { fieldGrants } from "./shared/field-grants";

const dataDir = kestrelDataDir();
const secondFactor = process.env.KESTREL_PLAYGROUND_MFA === "1";
const publishInLane = process.env.KESTREL_PLAYGROUND_PUBLISH_LANE === "1";
const transfer = process.env.KESTREL_PLAYGROUND_TRANSFER === "1";
const recordChanges = process.env.KESTREL_PLAYGROUND_AUDIT_CHANGES === "1";
const workingCopy = process.env.KESTREL_PLAYGROUND_WORKING_COPY === "1";
const presenceInLists = process.env.KESTREL_PLAYGROUND_PRESENCE_LISTS === "1";
const lastWriteWins = process.env.KESTREL_PLAYGROUND_LAST_WRITE_WINS === "1" ? (["settings", "redirects", "pages", "blog", "team", "departments", "media"] as const) : [];
const workflowMode = process.env.KESTREL_PLAYGROUND_WORKFLOW;
const workflow = workflowMode === "1" || workflowMode === "review";
const grants = process.env.KESTREL_PLAYGROUND_FIELD_GRANTS === "1" ? fieldGrants({ workingCopy }) : undefined;
const userManager = process.env.KESTREL_PLAYGROUND_USER_MANAGER === "1";
const features = [...modelFeatures, ...(process.env.KESTREL_PLAYGROUND_EVENTS_QUEUE === "1" || transfer ? ["eventsQueue" as const] : []), ...(workflow ? ["workflow" as const] : []), ...(secondFactor ? ["mfa" as const] : []), ...(transfer ? ["transfer" as const] : [])];

const workflowEntries: Record<string, WorkflowEntry> = {
  blog: workflowMode === "review" ? "review" : {
    template: "default",
    transitions: {
      publish: { from: ["draft", "finished"], to: "published", when: ["complete"], schedulable: true, comment: "optional" },
      unpublish: { from: "published", to: "draft", comment: "required" },
    },
  },
};

const pipelineChanges: PresetPipelineChanges<typeof contentTypes> = {};
const loginLimit = Number(process.env.KESTREL_PLAYGROUND_LOGIN_LIMIT ?? "0");
const idleTimeoutSeconds = Number(process.env.KESTREL_PLAYGROUND_IDLE_TIMEOUT ?? "0");
const ratelimit = loginLimit > 0 ? { login: { limit: loginLimit, windowSeconds: 60 }, loginAccount: { limit: loginLimit, windowSeconds: 60 } } : undefined;

const modules = presetModuleConfig({
  dataDir,
  blobstore: { use: "@michaelthielemann/kestrel-blobstore-filesystem", config: { root: resolve(dataDir, "blobs") } },
  model: contentModel,
  features,
  ...(workflow ? { workflow: workflowEntries } : {}),
  ...(workingCopy ? { revisions: { workingCopy: true } } : {}),
  ...(publishInLane ? { eventsQueue: { publishInLane } } : {}),
  ...(presenceInLists ? { presence: { inLists: true } } : {}),
  collectionsUi,
  homeSlug,
  prefixPrimary,
  fieldTypes,
  search: true,
  data,
  audit: { retentionDays: 365 },
  ...(process.env.KESTREL_PLAYGROUND_TRASH_ACTOR === "1" ? { trash: { recordActor: true } } : {}),
  replication: { siteId: "playground" },
  media: { replaceOriginals: true },
  robots: { policy: process.env.KESTREL_PLAYGROUND_ROBOTS === "allow" ? "allow" : "disallow" },
  ...(ratelimit === undefined ? {} : { ratelimit }),
  ...(idleTimeoutSeconds > 0 ? { session: { idleTimeoutSeconds } } : {}),
  ...(secondFactor ? { mfa: { issuer: "Kestrel playground" } } : {}),
  roles: {
    roles: { admin: ["*"], editor: ["pages.read", "pages.write", "pages.manage", ...(workflow ? ["pages.publish", "blog.publish"] : []), ...(workflowMode === "review" ? ["blog.submit"] : []), "blog.read", "blog.write", "blog.manage", "team.*", "departments.*", "media.*", "images.read", "settings.read", "redirects.*"], viewer: ["pages.read", "pages.manage", "blog.read", "blog.manage", "team.read", "departments.read", "settings.read", "media.read", "images.read"], ...grants?.roles, ...(userManager ? { manager: ["users.manage", "pages.read", "pages.write", "settings.read"], author: ["pages.read", "pages.write"] } : {}) },
    anonymous: ["pages.read", "blog.read", "settings.read", "media.read", ...(grants === undefined ? [] : ["team.read"])],
    ...(grants === undefined ? {} : { anonymousFields: grants.anonymousFields, fields: grants.fields }),
  },
  bootstrap: {
    username: "admin",
    passwordHash: "scrypt$522f4ac87bfe4bcd100ba47a7d2aaec2$dbfc3f2d6cc38a76b21973d7c6f6d310a09506581c665f1f6601fd8fb3fa9bc3959689aea3e389f4d53eb8c7e70791ad4065e308763dd44609904134f0f5ee98",
  },
  pipelines: pipelineChanges,
  overrides: { "@michaelthielemann/kestrel-links-default": { concurrency: 2 } },
});

export const preset = definePreset({ modules, features, collections: contentTypes, collectionsUi, fieldTypes, data, lastWriteWins, ...(recordChanges ? { audit: { recordChanges } } : {}), ...pipelineChanges });

export default defineConfig({ modules, stepLog: envStepLog(), triggers: preset.triggers, http: null });
