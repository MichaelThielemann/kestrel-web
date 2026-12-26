import { requestIdOf, responseForRun } from "@michaelthielemann/kestrel";
import fieldTypes from "#kestrel/field-types";
import bundledSchemas from "#kestrel/schemas";
import logger from "#kestrel/consumer-logger";
import collectionsUi from "~~/shared/collections-ui";
import { contentTypes, defaultLocale, features, locales, prefixPrimary } from "~~/shared/model";
import { customFieldTypes } from "../../../collections-ui";
import { getKestrel, getKestrelState } from "../../plugins/kestrel";
import { accessLists, probeDetailsSetting } from "../../plugins/access";
import { fieldAccessOf } from "../../utils/field-access";
import { partialSchema } from "../../utils/partial-schema";
import { reportScopesOf } from "../../utils/report-scope";
import { fieldSchemasOf } from "../../utils/bundled-schemas";
import { bootFailure } from "../../utils/boot-failure";
import { logSchemaOutcome, SCHEMA_PIPELINE } from "../../utils/schema-log";
import { bulkMaxEntriesOf, dataOf, llmsFullOf, maxCascadeOf, revisionsKeptOf, robotsOf, robotsPolicyOf, schemaFromRun, searchOf, sitemapOf, siteRoutesOf } from "../../utils/admin-schema";
import { workflowsOf, workingCopyRulesOf } from "../../utils/workflows";
import config from "~~/kestrel.config";

const TRIGGER_NAME = "GET /admin/schema";
const REPORT_SCOPE_TRIGGER = "report scope";
const FIELD_ACCESS_TRIGGER = "field access";

export default defineEventHandler((event) => {
  const begin = performance.now();
  const headers: Record<string, string> = {};
  for (const [key, value] of Object.entries(getRequestHeaders(event))) {
    if (typeof value === "string") headers[key.toLowerCase()] = value;
  }
  const { ip } = accessLists().resolve(event.node.req);
  const request = { requestId: requestIdOf(headers["x-request-id"]), method: event.method, path: getRequestURL(event).pathname, begin, ip };

  return logSchemaOutcome(logger, request, async (outcome) => {
    const kestrel = await getKestrel().catch(() => undefined);
    if (kestrel === undefined) throw createError(bootFailure(getKestrelState(), probeDetailsSetting()));

    const run = await kestrel.run(SCHEMA_PIPELINE, {
      trigger: { kind: "http", name: TRIGGER_NAME },
      headers,
      ...(ip === undefined ? {} : { ip }),
    });
    outcome.runId = run.runId;
    if (run.status >= 400) {
      const response = responseForRun(run);
      outcome.status = response.status;
      if (run.error !== undefined) outcome.reason = run.error;
      setResponseStatus(event, response.status);
      setResponseHeaders(event, response.headers);
      return response.body;
    }

    const described = kestrel.describe();
    const schema = schemaFromRun(run, {
      collectionsUi,
      features,
      prefixPrimary,
      siteRoutes: siteRoutesOf(config.modules),
      locales,
      defaultLocale,
      customTypes: customFieldTypes(contentTypes, fieldTypes),
      fieldSchemas: fieldSchemasOf(config.modules, bundledSchemas),
      collections: contentTypes,
      maxCascade: maxCascadeOf(config.modules),
      bulkMaxEntries: bulkMaxEntriesOf(config.modules),
      revisionsKept: revisionsKeptOf(config.modules),
      llmsFull: llmsFullOf(config.modules),
      search: searchOf(config.modules),
      data: dataOf(config.modules),
      robots: robotsOf(config.modules),
      robotsPolicy: robotsPolicyOf(config.modules, process.env),
      sitemap: sitemapOf(config.modules),
      triggers: described.triggers.http,
      pipelines: described.pipelines,
      workflows: workflowsOf(config.modules, contentTypes),
      workingCopies: workingCopyRulesOf(config.modules, contentTypes),
    });

    if (schema.status === 200) {
      const ask = (pipeline: string, name: string) => kestrel.run(pipeline, { trigger: { kind: "http", name }, headers, ...(ip === undefined ? {} : { ip }) });
      const scoped = new Set(described.pipelines.map((pipeline) => pipeline.name));
      const reports = await reportScopesOf(scoped, (pipeline) => ask(pipeline, REPORT_SCOPE_TRIGGER));
      if (reports !== undefined) schema.body.reports = reports;
      if (scoped.has("me")) schema.body = partialSchema(schema.body, fieldAccessOf(config.modules, await ask("me", FIELD_ACCESS_TRIGGER)));
    }

    outcome.status = schema.status;
    setResponseStatus(event, schema.status);
    setResponseHeaders(event, { "cache-control": "no-store", "x-content-type-options": "nosniff", "x-kestrel-run-id": run.runId });
    return schema.body;
  });
});
