import type { SiteTextKey } from '#kestrel-core/app/utils/site-i18n'

type Catalog = Record<SiteTextKey, string>

export const BUILT_IN_SITE_TEXTS: Readonly<Record<string, Catalog>> = {
  de: {
    skipLink: 'Zum Inhalt springen',
    navigationLabel: 'Hauptnavigation',
    languageLabel: 'Sprache',
    notFound: 'Seite nicht gefunden',
    forbidden: 'Zugriff nicht erlaubt',
    unavailable: 'Website vorübergehend nicht erreichbar',
    error: 'Es ist ein Fehler aufgetreten',
    home: 'Zur Startseite',
    retryHint: 'Bitte versuchen Sie es später erneut.',
    reload: 'Seite neu laden',
    reference: 'Support-Referenz',
    previewBanner: 'Vorschau — ungespeicherte Änderungen, nicht veröffentlicht',
    previewMissingTitle: 'Keine Vorschau verfügbar',
    previewMissingBody: 'Dieser Vorschau-Tab hat keine Daten mehr. Öffne die Vorschau erneut aus dem Editor.',
    previewUnknownBlock: 'Block konnte nicht gerendert werden: Unbekannter Block-Typ.',
    previewBlockError: 'Block konnte nicht gerendert werden:',
    previewBlockCause: 'Fehler im Block.',
    previewBlockSource: 'Datenquelle nicht erreichbar.',
    previewLayoutError: 'Layout konnte nicht gerendert werden.',
    previewLayoutFix: 'Lösung: Anderes Layout wählen.',
    previewHiddenBlock: 'Ausgeblendet',
    previewHiddenBlocks: '{count} ausgeblendete Blöcke werden nicht angezeigt.',
    previewHiddenBlocksOne: '{count} ausgeblendeter Block wird nicht angezeigt.',
    searchLabel: 'Website durchsuchen',
    searchMore: 'Weitere Treffer anzeigen',
    searchLoading: 'Suche wird geladen …',
    searchEmpty: 'Keine Treffer für „{query}“',
    searchEmptyCollection: 'Keine Treffer für „{query}“ in „{collection}“',
    searchResults: '{count} Treffer für „{query}“',
    searchResultsOne: '{count} Treffer für „{query}“',
    searchPartial: 'Kein Treffer enthält alle Wörter.',
    searchIncomplete: 'Ein Teil der Ergebnisse fehlt.',
    searchHint: 'Bitte mindestens zwei Buchstaben oder Ziffern eingeben.',
    searchError: 'Die Suche konnte nicht geladen werden.',
    searchRetry: 'Erneut versuchen',
    searchUnavailable: 'Die Suche ist derzeit nicht verfügbar.',
    searchNoScript: 'Die Suche benötigt JavaScript.',
    searchFilter: 'Ergebnisse eingrenzen',
    searchAll: 'Alle',
    previewMissingImage: 'Dieses Bild ist nicht mehr vorhanden.',
  },
  en: {
    skipLink: 'Skip to content',
    navigationLabel: 'Main navigation',
    languageLabel: 'Language',
    notFound: 'Page not found',
    forbidden: 'Access denied',
    unavailable: 'Site temporarily unavailable',
    error: 'Something went wrong',
    home: 'Back to homepage',
    retryHint: 'Please try again later.',
    reload: 'Reload page',
    reference: 'Support reference',
    previewBanner: 'Preview — unsaved changes, not published',
    previewMissingTitle: 'No preview available',
    previewMissingBody: 'This preview tab has no data. Reopen the preview from the editor.',
    previewUnknownBlock: 'Block could not be rendered: Unknown block type.',
    previewBlockError: 'Block could not be rendered:',
    previewBlockCause: 'Error in the block.',
    previewBlockSource: 'Data source not reachable.',
    previewLayoutError: 'The layout could not be rendered.',
    previewLayoutFix: 'Fix: Choose another layout.',
    previewHiddenBlock: 'Hidden',
    previewHiddenBlocks: '{count} hidden blocks are not shown.',
    previewHiddenBlocksOne: '{count} hidden block is not shown.',
    searchLabel: 'Search this site',
    searchMore: 'Show more results',
    searchLoading: 'Loading search …',
    searchEmpty: 'No results for "{query}"',
    searchEmptyCollection: 'No results for "{query}" in "{collection}"',
    searchResults: '{count} results for "{query}"',
    searchResultsOne: '{count} result for "{query}"',
    searchPartial: 'No result contains all the words.',
    searchIncomplete: 'Some results are missing.',
    searchHint: 'Enter at least two letters or digits.',
    searchError: 'Search could not be loaded.',
    searchRetry: 'Try again',
    searchUnavailable: 'Search is not available right now.',
    searchNoScript: 'Search needs JavaScript.',
    searchFilter: 'Narrow results',
    searchAll: 'All',
    previewMissingImage: 'This image is no longer available.',
  },
}

/** A frame text and the language it is written in, which differs from the page's when a fallback supplied it. */
export interface ResolvedSiteText {
  text: string
  lang: string
}

function languageCandidates(locale: string, defaultLocale: string): string[] {
  const base = (tag: string): string => tag.split('-')[0] ?? tag
  return [...new Set([locale, base(locale), defaultLocale, base(defaultLocale), 'en'])]
}

/**
 * The text of `key` for a page in `locale`: the project's override for the page language, else the built-in text of it,
 * then the same for the base language of a regional tag, for `defaultLocale` and finally for English.
 */
export function resolveSiteText(
  key: SiteTextKey,
  locale: string,
  defaultLocale: string,
  overrides: Readonly<Record<string, Partial<Record<string, string>>>>,
): ResolvedSiteText {
  for (const lang of languageCandidates(locale, defaultLocale)) {
    const text = Object.hasOwn(overrides, lang) ? overrides[lang]?.[key] : undefined
    const builtIn = Object.hasOwn(BUILT_IN_SITE_TEXTS, lang) ? BUILT_IN_SITE_TEXTS[lang]?.[key] : undefined
    const found = text ?? builtIn
    if (found !== undefined) return { text: found, lang }
  }
  return { text: BUILT_IN_SITE_TEXTS.en![key], lang: 'en' }
}

/** The `lang` attribute a text needs on its element: its own language when it differs from the page's, else none. */
export function siteTextLang(resolved: ResolvedSiteText, pageLang: string): string | undefined {
  return resolved.lang.toLowerCase() === pageLang.toLowerCase() ? undefined : resolved.lang
}

export function fillSiteText(text: string, values: Record<string, string>): string {
  return text.replace(/\{(\w+)\}/g, (match, name: string) => (Object.hasOwn(values, name) ? values[name]! : match))
}
