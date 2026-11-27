import { consoleLogger, requestIdOf, responseForRun } from "@michaelthielemann/kestrel";
import fieldTypes from "#kestrel/field-types";
import collectionsUi from "~~/shared/collections-ui";
import { contentTypes, defaultLocale, features, homeSlug, locales, prefixPrimary } from "~~/shared/model";
import { customFieldTypes } from "../../../collections-ui";
import { getKestrel, getKestrelState } from "../../plugins/kestrel";
import { accessLists, probeDetailsSetting } from "../../plugins/access";
import { bootFailure } from "../../utils/boot-failure";
import { logSchemaRequest, SCHEMA_PIPELINE } from "../../utils/schema-log";
import { llmsFullOf, maxCascadeOf, robotsOf, schemaFromRun, sitemapOf } from "../../utils/admin-schema";
import config from "~~/kestrel.config";

const TRIGGER_NAME = "GET /admin/schema";

export default defineEventHandler(async (event) => {
  const begin = performance.now();
  const headers: Record<string, string> = {};
  for (const [key, value] of Object.entries(getRequestHeaders(event))) {
    if (typeof value === "string") headers[key.toLowerCase()] = value;
  }
  const { ip } = accessLists().resolve(event.node.req);
  const logLine = (status: number, runId: string | undefined, reason?: string): void =>
    logSchemaRequest(consoleLogger, { runId, requestId: requestIdOf(headers["x-request-id"]), method: event.method, path: getRequestURL(event).pathname, status, begin, ip, reason });

  const kestrel = await getKestrel().catch(() => undefined);
  if (kestrel === undefined) {
    const failure = bootFailure(getKestrelState(), probeDetailsSetting());
    logLine(failure.statusCode, undefined, "kestrel is not running");
    throw createError(failure);
  }

  const run = await kestrel.run(SCHEMA_PIPELINE, {
    trigger: { kind: "http", name: TRIGGER_NAME },
    headers,
    ...(ip === undefined ? {} : { ip }),
  });
  if (run.status >= 400) {
    const response = responseForRun(run);
    logLine(response.status, run.runId, run.error);
    setResponseStatus(event, response.status);
    setResponseHeaders(event, response.headers);
    return response.body;
  }

  const schema = schemaFromRun(run, {
    collectionsUi,
    features,
    prefixPrimary,
    homeSlug,
    locales,
    defaultLocale,
    customTypes: customFieldTypes(contentTypes, fieldTypes),
    collections: contentTypes,
    maxCascade: maxCascadeOf(config.modules),
    llmsFull: llmsFullOf(config.modules),
    robots: robotsOf(config.modules),
    sitemap: sitemapOf(config.modules),
    triggers: kestrel.describe().triggers.http,
  });

  logLine(schema.status, run.runId);
  setResponseStatus(event, schema.status);
  setResponseHeaders(event, { "cache-control": "no-store", "x-content-type-options": "nosniff", "x-kestrel-run-id": run.runId });
  return schema.body;
});
