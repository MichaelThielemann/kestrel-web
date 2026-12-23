/** The texts of the public site's frame (skip link, labels, error page, preview notices, search) a project can override. */
export const SITE_TEXT_KEYS = [
  "skipLink",
  "navigationLabel",
  "languageLabel",
  "notFound",
  "forbidden",
  "unavailable",
  "error",
  "home",
  "retryHint",
  "reload",
  "reference",
  "previewBanner",
  "previewMissingTitle",
  "previewMissingBody",
  "previewUnknownBlock",
  "previewBlockError",
  "previewBlockCause",
  "previewBlockSource",
  "previewLayoutError",
  "previewLayoutFix",
  "previewHiddenBlock",
  "previewHiddenBlocks",
  "previewHiddenBlocksOne",
  "searchLabel",
  "searchMore",
  "searchLoading",
  "searchEmpty",
  "searchEmptyCollection",
  "searchResults",
  "searchResultsOne",
  "searchPartial",
  "searchIncomplete",
  "searchHint",
  "searchError",
  "searchRetry",
  "searchUnavailable",
  "searchNoScript",
  "searchFilter",
  "searchAll",
  "previewMissingImage",
] as const;

export type SiteTextKey = (typeof SITE_TEXT_KEYS)[number];

/** Per language tag, the frame texts a project sets or replaces; a key it leaves out keeps the built-in text. */
export type SiteI18n = Record<string, Partial<Record<SiteTextKey, string>>>;

/** Types the project's `shared/site-i18n.ts`: `export default defineSiteI18n({ fr: { skipLink: "…" } })`. */
export function defineSiteI18n(overrides: SiteI18n): SiteI18n {
  return overrides;
}
