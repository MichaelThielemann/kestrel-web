/** The page delivery pipelines the `delivery` feature composes, by role. */
export const PAGE_DELIVERY_PIPELINES = {
  publish: "publishPage",
  unpublish: "unpublishPage",
  publishStatus: "pagePublishStatus",
  staleStatus: "pagesStaleStatus",
  retryStale: "retryStalePages",
  publishAll: "publishAllPages",
  rerender: "rerenderPage",
} as const;

/** The pipelines the preset composes per routed collection, by role. */
export interface RoutedPipelineNames {
  publish: string;
  unpublish: string;
  publishStatus: string;
  referrers: string;
  referrersMany: string;
  preview: string;
  resolve: string;
  publishAll: string;
  rerender: string;
}

/**
 * The per-collection pipeline names of a routed collection: `pages` keeps `publishPage`, `pagePublishStatus`,
 * `pageReferrers`, `previewPagePath`, `resolvePage` and so on; any other collection gets `publish<Name>`,
 * `<name>PublishStatus`, `<name>Referrers`, `preview<Name>Path`, `resolve<Name>` with its own name.
 */
export function routedPipelineNames(collection: string): RoutedPipelineNames {
  const singular = collection === "pages" ? "Page" : collection.charAt(0).toUpperCase() + collection.slice(1);
  const lower = singular.charAt(0).toLowerCase() + singular.slice(1);
  return {
    publish: `publish${singular}`,
    unpublish: `unpublish${singular}`,
    publishStatus: `${lower}PublishStatus`,
    referrers: `${lower}Referrers`,
    referrersMany: `${lower}ReferrersMany`,
    preview: `preview${singular}Path`,
    resolve: `resolve${singular}`,
    publishAll: collection === "pages" ? PAGE_DELIVERY_PIPELINES.publishAll : `publishAll${collection.charAt(0).toUpperCase() + collection.slice(1)}`,
    rerender: `rerender${singular}`,
  };
}

/** The pipeline that lists the failed and withheld outputs of one content type: `pageTypeStatus` for `pages`, else `<name>TypeStatus`. */
export function typeStatusPipeline(type: string): string {
  return type === "pages" ? "pageTypeStatus" : `${type.charAt(0).toLowerCase()}${type.slice(1)}TypeStatus`;
}

/** Whether a pipeline is one of the per-document publish or unpublish pipelines a routed collection's write starts. */
export function isOwnDeliveryPipeline(pipeline: string): boolean {
  return /^(?:un)?publish[A-Z]/.test(pipeline) && !pipeline.startsWith("publishAll");
}

/**
 * The pipelines that answer the index files delivery-static exports, by file name. Each runs
 * `delivery.readIndexFile:<file>` and is routed at `GET /<file>`, which the site root answers too.
 */
export const INDEX_FILE_PIPELINES = {
  "sitemap.xml": "serveSitemapXml",
  "robots.txt": "serveRobotsTxt",
  "llms.txt": "serveLlmsTxt",
  "llms-full.txt": "serveLlmsFullTxt",
} as const;

/** A file name `INDEX_FILE_PIPELINES` answers. */
export type IndexFileName = keyof typeof INDEX_FILE_PIPELINES;

/** The file names `INDEX_FILE_PIPELINES` answers, in its order. */
export const INDEX_FILE_NAMES: readonly IndexFileName[] = ["sitemap.xml", "robots.txt", "llms.txt", "llms-full.txt"];

/** The site-root route of an index file, such as `GET /sitemap.xml`. */
export function indexFileRoute(file: IndexFileName): string {
  return `GET /${file}`;
}

/** The pipeline that answers a search index file, `delivery.readSearchIndex`. */
export const SEARCH_INDEX_PIPELINE = "serveSearchIndex";

/** The folder the search index files are served under; reserved for them while the search is on. */
export const SEARCH_INDEX_PATH = "/_search";

/** The route of a search index file, such as `GET /_search/de.json`, which the site root answers too. */
export const SEARCH_INDEX_ROUTE = "GET /_search/:file";

/** The pipeline that answers a data file, `delivery.readData`. */
export const DATA_FILE_PIPELINE = "serveData";

/** The folder the data files are served under; reserved for them while the preset writes any. */
export const DATA_FILE_PATH = "/_data";

/** The route of a data file, such as `GET /_data/team/de.json`, which the site root answers too. */
export const DATA_FILE_ROUTE = "GET /_data/:collection/:file";

/** The change an event name carries when a deleted entry is restored from the trash, as in `page.restoredFromTrash`; `restored` belongs to restoring a revision. */
export const RESTORED_FROM_TRASH_CHANGE = "restoredFromTrash";
