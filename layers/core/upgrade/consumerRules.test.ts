import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import type { SourceRuleContext } from "@michaelthielemann/kestrel-upgrade/plugin";
import { mediaUrlFromIdRule, privateFieldsRule, publishAllRule, rawHtmlRule, routeCacheRule, settingsKeyRule, trustedProxiesRule, unstableKeyRule } from "./consumerRules";

const created: string[] = [];

afterEach(() => {
  while (created.length > 0) rmSync(created.pop()!, { recursive: true, force: true });
});

function projectWith(files: Record<string, string>): SourceRuleContext {
  const root = mkdtempSync(join(tmpdir(), "kestrel-web-consumer-rules-"));
  created.push(root);
  for (const [rel, content] of Object.entries(files)) {
    const full = join(root, rel);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
  }
  return {
    root,
    scratch: root,
    readFile: (file) => {
      try {
        return readFileSync(file, "utf8");
      } catch {
        return undefined;
      }
    },
    answers: new Map(),
  };
}

const DELIVERY_MODEL = 'export const features = ["delivery", "images"] as const satisfies readonly Feature[];\n';

describe("settingsKeyRule", () => {
  it('flags refreshNuxtData("site:settings") in a .ts composable', async () => {
    const ctx = projectWith({ "app/composables/useThing.ts": 'refreshNuxtData("site:settings")\n' });
    const findings = await settingsKeyRule.check(ctx);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toContain("refreshNuxtData");
    expect(findings[0]?.fix.kind).toBe("manual");
  });

  it('flags clearNuxtData("site:settings") inside a .vue <script setup>', async () => {
    const ctx = projectWith({ "app/pages/foo.vue": '<script setup lang="ts">\nclearNuxtData("site:settings")\n</script>\n<template><div /></template>\n' });
    const findings = await settingsKeyRule.check(ctx);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toContain("clearNuxtData");
  });

  it("does nothing once the key already carries the locale", async () => {
    const ctx = projectWith({ "app/composables/useThing.ts": 'useNuxtData("site:settings:de")\n' });
    expect(await settingsKeyRule.check(ctx)).toEqual([]);
  });

  it("does nothing without app/ at all", async () => {
    const ctx = projectWith({ "shared/model.ts": DELIVERY_MODEL });
    expect(await settingsKeyRule.check(ctx)).toEqual([]);
  });
});

describe("mediaUrlFromIdRule", () => {
  it("flags a template binding that builds /api/media/<id>/file by hand (the Hero block's own shape)", async () => {
    const ctx = projectWith({
      "app/blocks/Hero.vue": [
        '<script setup lang="ts">',
        "const props = defineProps({ heading: textField({ required: true }), video: mediaField() })",
        "defineBlock({ label: 'Hero', slots: ['default'], icon: 'image' })",
        "</script>",
        "<template>",
        "  <section class=\"block-hero\">",
        '    <h1 v-if="heading">{{ heading }}</h1>',
        '    <video v-if="video" :src="`/api/media/${video.id}/file`" controls />',
        "  </section>",
        "</template>",
      ].join("\n"),
    });
    const findings = await mediaUrlFromIdRule.check(ctx);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.severity).toBe("error");
    expect(findings[0]?.fix.kind).toBe("manual");
    expect(findings[0]?.message).toContain("app/blocks/Hero.vue");
    expect(findings[0]?.suggestion).toContain("public path");
  });

  it("flags a script-level template literal built from an id", async () => {
    const ctx = projectWith({ "app/composables/useVideoUrl.ts": "export function useVideoUrl(id: string) {\n  return `/api/media/${id}/file`\n}\n" });
    const findings = await mediaUrlFromIdRule.check(ctx);
    expect(findings).toHaveLength(1);
  });

  it("flags string concatenation built from an id", async () => {
    const ctx = projectWith({ "app/composables/useVideoUrl.ts": "export function useVideoUrl(id: string) {\n  return '/api/media/' + id + '/file'\n}\n" });
    expect(await mediaUrlFromIdRule.check(ctx)).toHaveLength(1);
  });

  it("does not flag a plain literal API call with no interpolation", async () => {
    const ctx = projectWith({ "app/composables/useMediaList.ts": "export function useMediaList() {\n  return $fetch('/api/media')\n}\n" });
    expect(await mediaUrlFromIdRule.check(ctx)).toEqual([]);
  });

  it("does not flag reading the item's own public path", async () => {
    const ctx = projectWith({ "app/composables/useVideoUrl.ts": "export function useVideoUrl(item) {\n  return item.path\n}\n" });
    expect(await mediaUrlFromIdRule.check(ctx)).toEqual([]);
  });
});

describe("unstableKeyRule", () => {
  it("flags a useAsyncData key built from a useId() value", async () => {
    const ctx = projectWith({ "app/pages/foo.vue": '<script setup lang="ts">\nconst id = useId()\nuseAsyncData(`foo:${id}`, () => fetchFoo())\n</script>\n' });
    const findings = await unstableKeyRule.check(ctx);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toContain("useId()");
    expect(findings[0]?.fix.kind).toBe("none");
  });

  it("flags a fixed useFetch key next to a watch on useSiteLocale()", async () => {
    const ctx = projectWith({ "app/composables/useThing.ts": 'useFetch("foo", { watch: [useSiteLocale()] })\n' });
    const findings = await unstableKeyRule.check(ctx);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toContain("useSiteLocale()");
  });

  it("flags a fixed useFetch key next to a watch on a variable holding useSiteLocale()'s result (useSiteChrome's own shape)", async () => {
    const ctx = projectWith({
      "app/composables/useSiteChrome.ts": 'export function useSiteChrome() {\n  const locale = useSiteLocale()\n  return useFetch("site:chrome", { watch: [locale] })\n}\n',
    });
    const findings = await unstableKeyRule.check(ctx);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toContain("watches useSiteLocale()");
  });

  it("does nothing for a deterministic key with no useId() and no locale watch", async () => {
    const ctx = projectWith({ "app/composables/useThing.ts": 'useAsyncData(`foo:${props.id}:${locale.value}`, () => fetchFoo())\n' });
    expect(await unstableKeyRule.check(ctx)).toEqual([]);
  });

  it("reports a project-relative path in the message, never the scratch directory", async () => {
    const ctx = projectWith({ "app/composables/useThing.ts": 'useFetch("foo", { watch: [useSiteLocale()] })\n' });
    const findings = await unstableKeyRule.check(ctx);
    expect(findings[0]?.message).toContain("app/composables/useThing.ts");
    expect(findings[0]?.message).not.toContain(ctx.root);
  });
});

describe("routeCacheRule", () => {
  it("flags isr/cache/swr on a page route once delivery is on", async () => {
    const ctx = projectWith({
      "shared/model.ts": DELIVERY_MODEL,
      "nuxt.config.ts": 'export default defineNuxtConfig({ routeRules: { "/about/**": { isr: 60 } } })\n',
    });
    const findings = await routeCacheRule.check(ctx);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toContain('routeRules["/about/**"]');
    expect(findings[0]?.message).toContain('"isr"');
  });

  it("does nothing for a reserved prefix (/api, /media, /admin, /_preview, /_nuxt)", async () => {
    const ctx = projectWith({
      "shared/model.ts": DELIVERY_MODEL,
      "nuxt.config.ts": 'export default defineNuxtConfig({ routeRules: { "/api/**": { cache: true } } })\n',
    });
    expect(await routeCacheRule.check(ctx)).toEqual([]);
  });

  it("does nothing once delivery is not a feature", async () => {
    const ctx = projectWith({
      "shared/model.ts": 'export const features = ["images"] as const satisfies readonly Feature[];\n',
      "nuxt.config.ts": 'export default defineNuxtConfig({ routeRules: { "/about/**": { isr: 60 } } })\n',
    });
    expect(await routeCacheRule.check(ctx)).toEqual([]);
  });

  it("does nothing for a route rule that explicitly turns caching off (isr: false, cache: false)", async () => {
    const ctx = projectWith({
      "shared/model.ts": DELIVERY_MODEL,
      "nuxt.config.ts": 'export default defineNuxtConfig({ routeRules: { "/about/**": { isr: false }, "/contact": { cache: false } } })\n',
    });
    expect(await routeCacheRule.check(ctx)).toEqual([]);
  });
});

const OLD_LAYER_PACKAGE_JSON = '{ "dependencies": { "@michaelthielemann/kestrel-web": "^2.0.0" } }';
const NEW_LAYER_PACKAGE_JSON = '{ "dependencies": { "@michaelthielemann/kestrel-web": "^3.0.0" } }';

describe("publishAllRule", () => {
  it("tells, once delivery is on, that the first start re-renders every page and nothing needs running", async () => {
    const ctx = projectWith({ "shared/model.ts": DELIVERY_MODEL, "package.json": OLD_LAYER_PACKAGE_JSON });
    const findings = await publishAllRule.check(ctx);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.severity).toBe("info");
    expect(findings[0]?.suggestion).toContain("the first start of the upgraded build re-renders every published page in the background");
    expect(findings[0]?.suggestion).not.toContain("run Publish all");
    expect(findings[0]?.fix.kind).toBe("none");
  });

  it("says nothing without the delivery feature", async () => {
    const ctx = projectWith({ "shared/model.ts": 'export const features = ["images"] as const satisfies readonly Feature[];\n', "package.json": OLD_LAYER_PACKAGE_JSON });
    expect(await publishAllRule.check(ctx)).toEqual([]);
  });

  it("still fires once the layer's package.json range is already 3.x (the docs bump that range before the rest of the migration is done)", async () => {
    const ctx = projectWith({ "shared/model.ts": DELIVERY_MODEL, "package.json": NEW_LAYER_PACKAGE_JSON });
    expect(await publishAllRule.check(ctx)).toHaveLength(1);
  });

  it("fires the same way with no package.json at all", async () => {
    const ctx = projectWith({ "shared/model.ts": DELIVERY_MODEL });
    expect(await publishAllRule.check(ctx)).toHaveLength(1);
  });
});

describe("privateFieldsRule", () => {
  it("flags a private field read off a useMediaItem() result (destructured data)", async () => {
    const ctx = projectWith({
      "app/pages/foo.vue": '<script setup lang="ts">\nconst { data: media } = useMediaItem(() => id, locale)\nconsole.log(media.value.folder)\n</script>\n',
    });
    const findings = await privateFieldsRule.check(ctx);
    expect(findings.map((f) => f.message).join("\n")).toContain('"folder"');
  });

  it("flags a variant's state read off a tracked media item", async () => {
    const ctx = projectWith({
      "app/pages/foo.vue": '<script setup lang="ts">\nconst media = useMediaItem(() => id, locale)\nconsole.log(media.value.variants[0].state)\n</script>\n',
    });
    const findings = await privateFieldsRule.check(ctx);
    expect(findings.map((f) => f.message).join("\n")).toContain("variants[].state");
  });

  it("does not flag the same field name on an object the layer never loaded", async () => {
    const ctx = projectWith({
      "app/pages/foo.vue": '<script setup lang="ts">\nconst entry = useEntry()\nconsole.log(entry.value.createdAt, entry.value.folder)\n</script>\n',
    });
    expect(await privateFieldsRule.check(ctx)).toEqual([]);
  });

  it("flags a page timestamp read off useSitePage()", async () => {
    const ctx = projectWith({
      "app/components/PageDate.vue": '<script setup lang="ts">\nconst page = useSitePage()\nconst stamp = computed(() => page.value?.updatedAt)\n</script>\n',
    });
    const findings = await privateFieldsRule.check(ctx);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toContain('"updatedAt"');
    expect(findings[0]?.message).toContain("page");
    expect(findings[0]?.severity).toBe("info");
    expect(findings[0]?.fix.kind).toBe("none");
  });

  it("flags a page timestamp read off the page data under a site: key", async () => {
    const ctx = projectWith({
      "app/composables/usePageDate.ts": "export function usePageDate(path: string) {\n  const { data } = useNuxtData(`site:${path}`)\n  return data.value?.createdAt\n}\n",
    });
    const findings = await privateFieldsRule.check(ctx);
    expect(findings.map((f) => f.message).join("\n")).toContain('"createdAt"');
  });

  it("flags a page timestamp read off a value typed PageDocument, and leaves the settings key alone", async () => {
    const ctx = projectWith({
      "app/utils/stamp.ts": "import type { PageDocument } from '#kestrel-core/app/types/api'\nexport function stamp(page: PageDocument | null): number | undefined {\n  return page?.updatedAt\n}\n",
      "app/utils/settings.ts": "export function title() {\n  const { data } = useNuxtData('site:settings:de')\n  return data.value?.updatedAt\n}\n",
    });
    const findings = await privateFieldsRule.check(ctx);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.where.file).toContain("stamp.ts");
  });

  it("flags a private field read off an awaited useMediaItem() result, the docs' own shape", async () => {
    const ctx = projectWith({
      "app/components/Video.vue": '<script setup lang="ts">\nconst { data: videoItem } = await useMediaItem(() => props.id, locale)\nconst folder = computed(() => videoItem.value?.folder)\n</script>\n',
    });
    const findings = await privateFieldsRule.check(ctx);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toContain('"folder" of a media item');
  });

  it("flags a page timestamp read off an awaited useAsyncData() under a site: key", async () => {
    const ctx = projectWith({
      "app/pages/[...slug].vue": "<script setup lang=\"ts\">\nconst { data: page } = await useAsyncData(`site:page:${route.path}`, () => fetchPage())\nconst stamp = page.value?.updatedAt\n</script>\n",
    });
    const findings = await privateFieldsRule.check(ctx);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.id).toBe("site/private-fields:page.updatedAt");
  });

  it("flags a page timestamp read off an awaited useNuxtData() under a site: key, and leaves the awaited settings and locales keys alone", async () => {
    const ctx = projectWith({
      "app/composables/usePageDate.ts": "export async function usePageDate(path: string) {\n  const { data } = await useNuxtData(`site:${path}`)\n  return data.value?.updatedAt\n}\n",
      "app/composables/useTitle.ts": "export async function useTitle() {\n  const { data } = await useNuxtData('site:settings:de')\n  const { data: locales } = await useAsyncData('site:locales', () => load())\n  return [data.value?.updatedAt, locales.value?.createdAt]\n}\n",
    });
    const findings = await privateFieldsRule.check(ctx);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.where.file).toContain("usePageDate.ts");
  });

  it("flags a private field read in the template off a name the script bound", async () => {
    const ctx = projectWith({
      "app/components/MediaInfo.vue": '<script setup lang="ts">\nconst { data: media } = await useMediaItem(() => props.id, locale)\n</script>\n<template>\n  <p>{{ media.folder }}</p>\n</template>\n',
      "app/components/PageDate.vue": '<script setup lang="ts">\nconst page = useSitePage()\n</script>\n<template>\n  <time v-bind:title="page?.title" :datetime="page.updatedAt">{{ page?.title }}</time>\n</template>\n',
    });
    const findings = await privateFieldsRule.check(ctx);
    expect(findings.map((f) => [f.where.file?.slice(ctx.root.length + 1), f.id]).sort()).toEqual([
      ["app/components/MediaInfo.vue", "site/private-fields:folder"],
      ["app/components/PageDate.vue", "site/private-fields:page.updatedAt"],
    ]);
  });

  it("reports a field once per file when both the script and the template read it", async () => {
    const ctx = projectWith({
      "app/components/PageDate.vue": '<script setup lang="ts">\nconst page = useSitePage()\nconst stamp = computed(() => page.value?.updatedAt)\n</script>\n<template>\n  <time :datetime="page.updatedAt" />\n</template>\n',
    });
    expect(await privateFieldsRule.check(ctx)).toHaveLength(1);
  });

  it("does not flag a template reading the same field name off a name no script of the file bound", async () => {
    const ctx = projectWith({
      "app/components/Entry.vue": '<script setup lang="ts">\nconst entry = useEntry()\n</script>\n<template>\n  <time :datetime="entry.updatedAt">{{ media.folder }}</time>\n</template>\n',
      "app/components/Other.vue": '<script setup lang="ts">\nconst media = useMediaItem(() => id, locale)\n</script>\n<template><p /></template>\n',
    });
    expect(await privateFieldsRule.check(ctx)).toEqual([]);
  });

  it("leaves a template name alone that a v-for or a v-slot declares again", async () => {
    const ctx = projectWith({
      "app/components/List.vue": '<script setup lang="ts">\nconst { data: media } = await useMediaItem(() => id, locale)\nconst list = useEntries()\n</script>\n<template>\n  <ul><li v-for="(media, index) in list" :key="index" :title="media.folder">{{ media.folder }}</li></ul>\n</template>\n',
      "app/components/Slot.vue": '<script setup lang="ts">\nconst page = useSitePage()\n</script>\n<template>\n  <EntryList #default="{ page }"><time :datetime="page.updatedAt" /></EntryList>\n  <EntryList v-slot="{ item: { page: other } }">{{ other.updatedAt }}</EntryList>\n</template>\n',
    });
    expect(await privateFieldsRule.check(ctx)).toEqual([]);
  });

  it("still reads the template outside the v-for that declares the name again", async () => {
    const ctx = projectWith({
      "app/components/List.vue": '<script setup lang="ts">\nconst { data: media } = await useMediaItem(() => id, locale)\n</script>\n<template>\n  <p>{{ media.folder }}</p>\n  <ul><li v-for="media in list">{{ media.folder }}</li></ul>\n</template>\n',
    });
    expect(await privateFieldsRule.check(ctx)).toHaveLength(1);
  });

  it("ignores a template comment and a string literal in the script that look like a binding", async () => {
    const ctx = projectWith({
      "app/components/Comment.vue": '<script setup lang="ts">\nconst page = useSitePage()\n</script>\n<template>\n  <!-- <time :datetime="page.updatedAt" /> -->\n  <p />\n</template>\n',
      "app/components/Literal.vue": '<script setup lang="ts">\nconst page = useSitePage()\nconst markup = \'<time :datetime="page.updatedAt" />\'\n</script>\n<template><p /></template>\n',
    });
    expect(await privateFieldsRule.check(ctx)).toEqual([]);
  });

  it("checks each script block with the names it binds itself", async () => {
    const ctx = projectWith({
      "app/components/Two.vue": '<script lang="ts">\nexport function current() {\n  const page = useSitePage()\n  return page\n}\n</script>\n<script setup lang="ts">\nconst page = useEntry()\nconst stamp = page.updatedAt\n</script>\n<template><p /></template>\n',
    });
    expect(await privateFieldsRule.check(ctx)).toEqual([]);
  });

  it("flags a page timestamp only directly on the page, not on a content field of the same name", async () => {
    const ctx = projectWith({
      "app/components/Event.vue": '<script setup lang="ts">\nconst page = useSitePage()\nconst start = page.value?.content.event.updatedAt\n</script>\n<template>\n  <time :datetime="page.content.event.updatedAt" />\n</template>\n',
    });
    expect(await privateFieldsRule.check(ctx)).toEqual([]);
  });
});

describe("trustedProxiesRule", () => {
  it("names each deployment file that sets a forwarding policy without trusted proxies", async () => {
    const ctx = projectWith({
      ".deployment/start.sh": "export NUXT_KESTREL_ACCESS_TRUSTED_HEADER=cf-connecting-ip\nnode .output/server/index.mjs\n",
      "deploy/app.env": "NUXT_KESTREL_ACCESS_TRUST_PROXY=true\n",
      "nuxt.config.ts": "export default defineNuxtConfig({ runtimeConfig: { kestrel: { access: { trustProxy: true } } } });\n",
      "app/pages/index.vue": "<template><p>trustProxy</p></template>\n",
      "node_modules/x/start.sh": "NUXT_KESTREL_ACCESS_TRUST_PROXY=true\n",
    });
    const findings = await trustedProxiesRule.check(ctx);
    expect(findings.map((f) => f.where.file?.slice(ctx.root.length + 1)).sort()).toEqual([".deployment/start.sh", "deploy/app.env", "nuxt.config.ts"]);
    expect(findings.every((f) => f.severity === "info" && f.fix.kind === "none")).toBe(true);
    expect(findings[0]?.message).toContain("NUXT_KESTREL_ACCESS_TRUSTED_PROXIES");
  });

  it("stays quiet when the project lists trusted proxies or sets no forwarding policy", async () => {
    expect(await trustedProxiesRule.check(projectWith({ "start.sh": "NUXT_KESTREL_ACCESS_TRUSTED_HEADER=x-real-ip\nNUXT_KESTREL_ACCESS_TRUSTED_PROXIES=10.0.0.0/8\n" }))).toEqual([]);
    expect(await trustedProxiesRule.check(projectWith({ "start.sh": "NUXT_KESTREL_ACCESS_ADMIN=10.0.0.0/8\n" }))).toEqual([]);
  });
});

const OLD_PROSE = readFileSync(fileURLToPath(new URL("./__fixtures__/site-2.0/app/blocks/Prose.vue", import.meta.url)), "utf8");
const TEMPLATE_PROSE = readFileSync(fileURLToPath(new URL("../../../packages/create-kestrel/template/app/blocks/Prose.vue", import.meta.url)), "utf8");

describe("rawHtmlRule", () => {
  it("warns about the Prose block earlier projects were created with, naming the file and the line", async () => {
    const ctx = projectWith({ "app/blocks/Prose.vue": OLD_PROSE });
    const findings = await rawHtmlRule.check(ctx);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.severity).toBe("warning");
    expect(findings[0]?.fix.kind).toBe("manual");
    expect(findings[0]?.message).toContain("app/blocks/Prose.vue renders HTML itself (v-html at line 13)");
    expect(findings[0]?.suggestion).toContain("<KestrelRichtext");
  });

  it("is quiet about the Prose block new projects are created with", async () => {
    expect(await rawHtmlRule.check(projectWith({ "app/blocks/Prose.vue": TEMPLATE_PROSE }))).toEqual([]);
  });

  it("warns about innerHTML bound in a layout's template and assigned in a collection view's script", async () => {
    const ctx = projectWith({
      "app/layouts/default.vue": '<template>\n  <main :innerHTML="banner" />\n</template>\n',
      "app/components/global/NewsList.vue": '<script setup lang="ts">\nconst box = ref()\nonMounted(() => { box.value.innerHTML = props.teaser })\n</script>\n<template><div ref="box" /></template>\n',
    });
    const findings = await rawHtmlRule.check(ctx);
    expect(findings.map((f) => f.where.file?.slice(ctx.root.length + 1)).sort()).toEqual(["app/components/global/NewsList.vue", "app/layouts/default.vue"]);
    expect(findings.map((f) => f.message).join("\n")).toContain(":innerHTML at line 2");
    expect(findings.map((f) => f.message).join("\n")).toContain("innerHTML assignment at line 3");
  });

  it("leaves an innerHTML key in useHead and a v-html outside blocks, layouts and collection views alone", async () => {
    const ctx = projectWith({
      "app/layouts/default.vue": "<script setup lang=\"ts\">\nuseHead({ script: [{ type: 'application/ld+json', innerHTML: '{}' }] })\n</script>\n<template><slot /></template>\n",
      "app/components/Legacy.vue": '<template><div v-html="x" /></template>\n',
    });
    expect(await rawHtmlRule.check(ctx)).toEqual([]);
  });
});
