import type { ContentModelType, Feature, UntranslatedPagesPolicy } from "#kestrel/pipelines";

export const locales = __LOCALES__ as const;
export const defaultLocale = __DEFAULT_LOCALE__;

export const prefixPrimary = false;

export const untranslatedPages: UntranslatedPagesPolicy = "notFound";
export const previewBanner = true;

export const homeSlug = "home";

export type Locale = (typeof locales)[number];

export const contentTypes = {
  settings: {
    kind: "single",
    fields: {
      title: { type: "text", required: true, localized: true },
      titlePosition: { type: "enum", options: ["suffix", "prefix"] },
      titleSeparator: { type: "text" },
      description: { type: "text", localized: true },
      navigation: { type: "json", localized: true },
    },
  },
  redirects: __REDIRECTS_TYPE__,
  pages: {
    kind: "multi",
    fields: {
      slug: { type: "slug", required: true, localized: true },
      title: { type: "text", required: true, localized: true },
      body: { type: "json", localized: true },
      seo: { type: "json", localized: true },
      status: { type: "enum", options: ["draft", "finished", "published"], required: true, localized: true },
      shareImage: { type: "ref", to: "media" },
      parent: { type: "ref", to: "pages" },
    },
  },
} satisfies Record<string, ContentModelType>;

export type ContentTypeName = keyof typeof contentTypes;

export const contentModel = { locales: [...locales], defaultLocale, types: contentTypes };

export const features = __FEATURES__ as const satisfies readonly Feature[];
