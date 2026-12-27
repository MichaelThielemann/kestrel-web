import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ESLint } from 'eslint'
import type { Linter } from 'eslint'
import { beforeAll, describe, expect, it } from 'vitest'

const repoRoot = fileURLToPath(new URL('..', import.meta.url))
const configPath = fileURLToPath(new URL('../playground/eslint.config.mjs', import.meta.url))

let configPromise: Promise<Linter.Config[]> | undefined

function isConfigList(value: unknown): value is Linter.Config[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'object' && entry !== null)
}

function loadConfig(): Promise<Linter.Config[]> {
  configPromise ??= (async () => {
    const composer: unknown = await import(configPath)
    const composed: unknown =
      typeof composer === 'object' && composer !== null && 'default' in composer ? await composer.default : undefined
    if (!isConfigList(composed)) throw new Error('the lint configuration does not compose to a list')
    return composed
  })()
  return configPromise
}

let virtualEslint: ESLint
let fixtureEslint: ESLint

async function lintVirtual(code: string, filePath: string): Promise<Linter.LintMessage[]> {
  const [result] = await virtualEslint.lintText(code, { filePath })
  return result?.messages ?? []
}

async function lintFixtureFile(relativePath: string): Promise<Linter.LintMessage[]> {
  const [result] = await fixtureEslint.lintFiles([relativePath])
  return result?.messages ?? []
}

function expectMessage(messages: Linter.LintMessage[], ruleId: string, messageIncludes: string): void {
  const found = messages.some((m) => m.ruleId === ruleId && m.message.includes(messageIncludes))
  expect(
    found,
    `expected ${ruleId} with a message including "${messageIncludes}", got: ${JSON.stringify(messages.map((m) => ({ ruleId: m.ruleId, message: m.message })))}`,
  ).toBe(true)
}

describe('project-specific eslint rules have a violating fixture', () => {
  beforeAll(async () => {
    const fullConfig = await loadConfig()
    const virtualConfig = fullConfig.filter((entry) => !entry.name?.startsWith('kestrel/type-aware'))
    virtualEslint = new ESLint({ cwd: repoRoot, overrideConfigFile: true, overrideConfig: virtualConfig })
    const fixtureConfig = fullConfig.filter((entry) => entry.name !== 'kestrel/lint-fixtures-ignore')
    fixtureEslint = new ESLint({ cwd: repoRoot, overrideConfigFile: true, overrideConfig: fixtureConfig })
  })

  it.each([
    ["confirm('lost?');\n", 'no-restricted-globals'],
    ["window.confirm('lost?');\n", 'no-restricted-properties'],
    ["globalThis.confirm('lost?');\n", 'no-restricted-properties'],
  ])("kestrel/shared-confirm-dialog: bans the browser's question %j", async (code, rule) => {
    expectMessage(await lintVirtual(code, 'layers/admin/app/probe.ts'), rule, 'shared confirm dialog')
  })

  it('kestrel/linear-expressions: bans an expression whose time grows with the square of the text, in a layer and in a package', async () => {
    const trimmed = 'export const trimmed = (path: string) => path.replace(/\\/+$/, "");\n'
    for (const file of [
      'layers/public/app/utils/probe.ts',
      'layers/core/server/utils/probe.ts',
      'packages/renderer-nuxt/probe.ts',
    ]) {
      expectMessage(await lintVirtual(trimmed, file), 'regexp/no-super-linear-move', 'quadratic')
    }
    const edges = 'export const edges = (text: string) => /^\\s*(.*?)\\s*$/.exec(text);\n'
    expectMessage(
      await lintVirtual(edges, 'layers/admin/app/utils/probe.ts'),
      'regexp/no-super-linear-backtracking',
      'exchange',
    )
    const linear = await lintVirtual(
      'export const trimmed = (path: string) => path.replace(/(?<!\\/)\\/+$/, "");\n',
      'layers/admin/app/utils/probe.ts',
    )
    expect(linear.filter(({ ruleId }) => ruleId?.startsWith('regexp/'))).toEqual([])
  })

  it('kestrel/layer-boundaries: bans `as unknown as T`', async () => {
    const messages = await lintVirtual('const x = 1 as unknown as string;\n', 'layers/admin/app/probe.ts')
    expectMessage(messages, 'no-restricted-syntax', 'as unknown as T` is banned')
  })

  it('kestrel/layer-boundaries: bans `as any`', async () => {
    const messages = await lintVirtual('const x = 1 as any;\n', 'layers/admin/app/probe.ts')
    expectMessage(messages, 'no-restricted-syntax', 'as any` is banned')
  })

  it('kestrel/layer-boundaries: bans a relative import crossing a layer', async () => {
    const messages = await lintVirtual(
      'import { x } from "../../core/app/utils/foo";\n',
      'layers/admin/app/actions/probe.ts',
    )
    expectMessage(messages, 'no-restricted-syntax', 'Relative imports must not cross a layer')
  })

  it('kestrel/layer-boundaries: bans a `~~/layers/...` import crossing a layer', async () => {
    const messages = await lintVirtual('import { x } from "~~/layers/admin/app/foo";\n', 'layers/public/app/probe.ts')
    expectMessage(messages, 'no-restricted-syntax', 'Absolute `~~/layers/...` imports must not cross a layer')
  })

  it('kestrel/no-admin-from-public-or-core: bans `#kestrel-admin/*` outside layers/admin (proves the `#` escaping in the glob pattern)', async () => {
    const messages = await lintVirtual(
      'import { x } from "#kestrel-admin/actions/foo";\n',
      'layers/public/app/probe.ts',
    )
    expectMessage(messages, 'no-restricted-imports', 'Only layers/admin may import #kestrel-admin/*.')
  })

  it('kestrel/no-backend-in-ui-layers: bans a Kestrel backend import in a UI layer', async () => {
    const messages = await lintVirtual(
      'import { x } from "@michaelthielemann/kestrel";\n',
      'layers/public/app/probe.ts',
    )
    expectMessage(
      messages,
      '@typescript-eslint/no-restricted-imports',
      'UI code does not import Kestrel backend packages',
    )
  })

  it("kestrel/no-backend-in-ui-layers: allows the renderer's static-marker subpath, and only that subpath of the renderer", async () => {
    const marker = await lintVirtual(
      'import { DELIVERY_ATTRIBUTE } from "@michaelthielemann/kestrel-renderer-nuxt/static-marker";\n',
      'layers/public/app/probe.ts',
    )
    expect(marker.some((m) => m.ruleId === '@typescript-eslint/no-restricted-imports')).toBe(false)

    const root = await lintVirtual(
      'import { createRendererNuxt } from "@michaelthielemann/kestrel-renderer-nuxt";\n',
      'layers/public/app/probe.ts',
    )
    expectMessage(root, '@typescript-eslint/no-restricted-imports', 'UI code does not import Kestrel backend packages')
  })

  it('kestrel/no-backend-in-ui-layers: allows the dependency-free subpaths of delivery-static, and only those', async () => {
    for (const source of [
      'import { pageUrl } from "@michaelthielemann/kestrel-delivery-static/site-url";\n',
      'import { dataFilePath } from "@michaelthielemann/kestrel-delivery-static/data-format";\n',
      'import { searchTargetsOf } from "@michaelthielemann/kestrel-delivery-static/search-format";\n',
    ]) {
      const messages = await lintVirtual(source, 'layers/public/app/probe.ts')
      expect(
        messages.some((m) => m.ruleId === '@typescript-eslint/no-restricted-imports'),
        source,
      ).toBe(false)
    }

    const impl = await lintVirtual(
      'import { createDeliveryStatic } from "@michaelthielemann/kestrel-delivery-static/impl";\n',
      'layers/public/app/probe.ts',
    )
    expectMessage(impl, '@typescript-eslint/no-restricted-imports', 'UI code does not import Kestrel backend packages')
  })

  it("kestrel/no-backend-in-ui-layers: allows contracts' html-allowlist subpath, and only that subpath of contracts", async () => {
    const allowlist = await lintVirtual(
      'import { HTML_ALLOWED_TAGS } from "@michaelthielemann/kestrel-contracts/helpers/html-allowlist";\n',
      'layers/public/app/probe.ts',
    )
    expect(allowlist.some((m) => m.ruleId === '@typescript-eslint/no-restricted-imports')).toBe(false)

    const persistence = await lintVirtual(
      'import { PERSISTENCE } from "@michaelthielemann/kestrel-contracts/persistence2";\n',
      'layers/public/app/probe.ts',
    )
    expectMessage(
      persistence,
      '@typescript-eslint/no-restricted-imports',
      'UI code does not import Kestrel backend packages',
    )
  })

  it("kestrel/no-backend-in-ui-layers: allows contracts' value rules helper subpath, which holds the rules on the input of a text", async () => {
    const rules = await lintVirtual(
      'import { brokenValueRules } from "@michaelthielemann/kestrel-contracts/helpers/value-rules";\n',
      'layers/admin/app/probe.ts',
    )
    expect(rules.some((m) => m.ruleId === '@typescript-eslint/no-restricted-imports')).toBe(false)
  })

  it("kestrel/no-backend-in-ui-layers: allows contracts' markup helper subpath, which holds the limits a text is read to", async () => {
    const markup = await lintVirtual(
      'import { cleaningGuard } from "@michaelthielemann/kestrel-contracts/helpers/markup";\n',
      'layers/public/app/probe.ts',
    )
    expect(markup.some((m) => m.ruleId === '@typescript-eslint/no-restricted-imports')).toBe(false)
  })

  it("kestrel/no-backend-in-ui-layers: allows contracts' blocks helper subpath in a UI layer", async () => {
    const blocks = await lintVirtual(
      'import { omitHiddenBlocks } from "@michaelthielemann/kestrel-contracts/helpers/blocks";\n',
      'layers/public/app/probe.ts',
    )
    expect(blocks.some((m) => m.ruleId === '@typescript-eslint/no-restricted-imports')).toBe(false)
  })

  it("kestrel/no-backend-in-ui-layers: allows contracts' session-headers subpath, and not the session helpers beside it", async () => {
    const headers = await lintVirtual(
      'import { ACCOUNT_HEADER } from "@michaelthielemann/kestrel-contracts/helpers/session-headers";\n',
      'layers/admin/app/probe.ts',
    )
    expect(headers.some((m) => m.ruleId === '@typescript-eslint/no-restricted-imports')).toBe(false)

    const session = await lintVirtual(
      'import { ACCOUNT_HEADER } from "@michaelthielemann/kestrel-contracts/helpers/session";\n',
      'layers/admin/app/probe.ts',
    )
    expectMessage(
      session,
      '@typescript-eslint/no-restricted-imports',
      'UI code does not import Kestrel backend packages',
    )
  })

  it("kestrel/no-backend-in-ui-layers: allows contracts' content-schema helper subpath, which holds the bound of an address", async () => {
    const schema = await lintVirtual(
      'import { SLUG_MAX_LENGTH } from "@michaelthielemann/kestrel-contracts/helpers/content-schema";\n',
      'layers/admin/app/probe.ts',
    )
    expect(schema.some((m) => m.ruleId === '@typescript-eslint/no-restricted-imports')).toBe(false)
  })

  it("kestrel/no-backend-in-ui-layers: allows contracts' identifiers helper subpath, which holds the corrections of typed names", async () => {
    const identifiers = await lintVirtual(
      'import { correctName } from "@michaelthielemann/kestrel-contracts/helpers/identifiers";\n',
      'layers/admin/app/probe.ts',
    )
    expect(identifiers.some((m) => m.ruleId === '@typescript-eslint/no-restricted-imports')).toBe(false)
  })

  it("kestrel/no-backend-in-ui-layers: allows contracts' field-bounds helper subpath, which counts characters and decimal places as the server does", async () => {
    const bounds = await lintVirtual(
      'import { textLength } from "@michaelthielemann/kestrel-contracts/helpers/field-bounds";\n',
      'layers/admin/app/probe.ts',
    )
    expect(bounds.some((m) => m.ruleId === '@typescript-eslint/no-restricted-imports')).toBe(false)
  })

  it("kestrel/no-backend-in-ui-layers: allows contracts' length-limits helper subpath, which holds the bounds of names and texts", async () => {
    const limits = await lintVirtual(
      'import { LENGTH_LIMITS } from "@michaelthielemann/kestrel-contracts/helpers/length-limits";\n',
      'layers/admin/app/probe.ts',
    )
    expect(limits.some((m) => m.ruleId === '@typescript-eslint/no-restricted-imports')).toBe(false)
  })

  it("kestrel/no-backend-in-ui-layers: allows contracts' mediaType helper subpath in a UI layer", async () => {
    const mediaType = await lintVirtual(
      'import { mediaTypeMatches } from "@michaelthielemann/kestrel-contracts/helpers/mediaType";\n',
      'layers/core/app/utils/probe.ts',
    )
    expect(mediaType.some((m) => m.ruleId === '@typescript-eslint/no-restricted-imports')).toBe(false)
  })

  it("kestrel/no-backend-in-ui-layers: allows images-default's framing and refit subpaths in the admin, and no other of images-default", async () => {
    const framing = await lintVirtual(
      'import { cropForRatio } from "@michaelthielemann/kestrel-images-default/framing";\n',
      'layers/admin/app/probe.ts',
    )
    expect(framing.some((m) => m.ruleId === '@typescript-eslint/no-restricted-imports')).toBe(false)

    const refit = await lintVirtual(
      'import { refitFraming } from "@michaelthielemann/kestrel-images-default/refit";\n',
      'layers/admin/app/probe.ts',
    )
    expect(refit.some((m) => m.ruleId === '@typescript-eslint/no-restricted-imports')).toBe(false)

    const root = await lintVirtual(
      'import images from "@michaelthielemann/kestrel-images-default";\n',
      'layers/admin/app/probe.ts',
    )
    expectMessage(root, '@typescript-eslint/no-restricted-imports', 'UI code does not import Kestrel backend packages')

    const impl = await lintVirtual(
      'import { createImages } from "@michaelthielemann/kestrel-images-default/impl";\n',
      'layers/admin/app/probe.ts',
    )
    expectMessage(impl, '@typescript-eslint/no-restricted-imports', 'UI code does not import Kestrel backend packages')
  })

  it("kestrel/no-backend-in-ui-layers: allows media-default's transliterate subpath in the admin, and only that subpath of media-default", async () => {
    const subpath = await lintVirtual(
      'import { transliterate } from "@michaelthielemann/kestrel-media-default/transliterate";\n',
      'layers/admin/app/probe.ts',
    )
    expect(subpath.some((m) => m.ruleId === '@typescript-eslint/no-restricted-imports')).toBe(false)

    const root = await lintVirtual(
      'import media from "@michaelthielemann/kestrel-media-default";\n',
      'layers/admin/app/probe.ts',
    )
    expectMessage(root, '@typescript-eslint/no-restricted-imports', 'UI code does not import Kestrel backend packages')
  })

  it('kestrel/no-backend-in-ui-layers: allows the leaf modules that measure a name and correct a text or a file name, and not the pipeline helpers beside them', async () => {
    for (const source of [
      'kestrel-contracts/helpers/field-bounds',
      'kestrel-contracts/helpers/length-limits',
      'kestrel-contracts/helpers/text-characters',
      'kestrel-media-default/names',
    ]) {
      const messages = await lintVirtual(
        `import * as leaf from "@michaelthielemann/${source}";\n`,
        'layers/admin/app/probe.ts',
      )
      expect(
        messages.some((m) => m.ruleId === '@typescript-eslint/no-restricted-imports'),
        source,
      ).toBe(false)
    }
    for (const source of [
      'kestrel-contracts/helpers/corrections',
      'kestrel-contracts/helpers/corrections.texts',
      'kestrel-media-default/impl',
    ]) {
      const messages = await lintVirtual(
        `import * as steps from "@michaelthielemann/${source}";\n`,
        'layers/admin/app/probe.ts',
      )
      expectMessage(
        messages,
        '@typescript-eslint/no-restricted-imports',
        'UI code does not import Kestrel backend packages',
      )
    }
  })

  it('kestrel/backend-types-only-in-core-app-types: bans a value import of a Kestrel backend package', async () => {
    const messages = await lintVirtual(
      'import { x } from "@michaelthielemann/kestrel";\n',
      'layers/core/app/types/probe.ts',
    )
    expectMessage(
      messages,
      '@typescript-eslint/no-restricted-imports',
      'layers/core/app/types may import Kestrel backend packages as types only.',
    )
  })

  it("kestrel/backend-types-only-in-core-app-types: bans a type-only import from a backend package's impl subpath", async () => {
    const messages = await lintVirtual(
      'import type { X } from "@michaelthielemann/kestrel-media-default/impl";\n',
      'layers/core/app/types/probe.ts',
    )
    expectMessage(
      messages,
      '@typescript-eslint/no-restricted-imports',
      'layers/core/app/types takes its types from the generated OpenAPI document',
    )
  })

  it('kestrel/backend-types-only-in-core-app-types: bans a value import of a two-segment impl subpath', async () => {
    const messages = await lintVirtual(
      'import { x } from "@michaelthielemann/kestrel-media-default/dist/impl";\n',
      'layers/core/app/types/probe.ts',
    )
    expectMessage(
      messages,
      '@typescript-eslint/no-restricted-imports',
      'layers/core/app/types takes its types from the generated OpenAPI document',
    )
  })

  it('kestrel/backend-types-only-in-core-app-types: bans a type-only import of impl nested under a further subpath', async () => {
    const messages = await lintVirtual(
      'import type { X } from "@michaelthielemann/kestrel-media-default/impl/media";\n',
      'layers/core/app/types/probe.ts',
    )
    expectMessage(
      messages,
      '@typescript-eslint/no-restricted-imports',
      'layers/core/app/types takes its types from the generated OpenAPI document',
    )
  })

  it('kestrel/backend-types-only-in-core-app-types: bans a value import of a two-segment non-impl subpath but allows it as a type', async () => {
    const valueMessages = await lintVirtual(
      'import { x } from "@michaelthielemann/kestrel-contracts/src/persistence";\n',
      'layers/core/app/types/probe.ts',
    )
    expectMessage(
      valueMessages,
      '@typescript-eslint/no-restricted-imports',
      'layers/core/app/types may import Kestrel backend packages as types only.',
    )

    const typeMessages = await lintVirtual(
      'import type { X } from "@michaelthielemann/kestrel-contracts/src/persistence";\n',
      'layers/core/app/types/probe.ts',
    )
    expect(typeMessages.some((m) => m.ruleId === '@typescript-eslint/no-restricted-imports')).toBe(false)
  })

  it('kestrel/ui-kit-first and its companion rules: ban raw controls, restricted attributes/classes and disguised role/is bindings', async () => {
    const code = `<template>
  <div>
    <div v-html="raw"></div>
    <table></table>
    <button></button>
    <input>
    <select></select>
    <textarea></textarea>
    <dialog></dialog>
    <div role="button"></div>
    <a href="#">go</a>
    <component is="table" />
    <div class="ui-button--primary"></div>
    <Table></Table>
    <component :is="'table'" />
    <div :role="'button'"></div>
  </div>
</template>
<script setup lang="ts">
const raw = "<b>x</b>"
</script>
`
    const messages = await lintVirtual(code, 'layers/admin/app/components/Probe.vue')
    expectMessage(messages, 'vue/no-v-html', '')
    expectMessage(messages, 'vue/no-restricted-html-elements', 'Use KestrelUiTable')
    expectMessage(messages, 'vue/no-restricted-html-elements', 'Use KestrelUiButton')
    expectMessage(messages, 'vue/no-restricted-html-elements', 'Use KestrelUiTextInput')
    expectMessage(messages, 'vue/no-restricted-html-elements', 'Use KestrelUiSelect')
    expectMessage(messages, 'vue/no-restricted-html-elements', 'Use KestrelUiTextarea')
    expectMessage(messages, 'vue/no-restricted-html-elements', 'Use KestrelUiDialog')
    expectMessage(messages, 'vue/no-restricted-static-attribute', 'Use KestrelUiButton instead of role="button"')
    expectMessage(messages, 'vue/no-restricted-static-attribute', 'A link that goes nowhere is a button')
    expectMessage(messages, 'vue/no-restricted-static-attribute', 'Use the KestrelUi* component')
    expectMessage(messages, 'vue/no-restricted-class', '')
    expectMessage(messages, 'vue/no-restricted-syntax', 'Raw control in mixed case')
    expectMessage(messages, 'vue/no-restricted-syntax', 'Use the KestrelUi* component')
    expectMessage(messages, 'vue/no-restricted-syntax', 'Use KestrelUiButton instead of :role="\'button\'"')
  })

  it('kestrel/explicit-layer-imports: reports a layer composable that is used without an import', async () => {
    const messages = await lintVirtual('export const labels = useT();\n', 'layers/admin/app/probe.ts')
    expectMessage(
      messages,
      'kestrel/explicit-layer-imports',
      '`useT` is used through auto-import; import it from `#kestrel-admin/composables/useT`.',
    )
  })

  it("kestrel/explicit-layer-imports: names the core layer and a relative path for a public file's own layer", async () => {
    const core = await lintVirtual('export const status = apiErrorStatus(error);\n', 'layers/public/app/probe.ts')
    expectMessage(core, 'kestrel/explicit-layer-imports', 'import it from `#kestrel-core/app/utils/api-error`')
    const own = await lintVirtual('export const site = useSiteLocale();\n', 'layers/public/app/components/probe.ts')
    expectMessage(own, 'kestrel/explicit-layer-imports', 'import it from `../composables/useSite`')
  })

  it('kestrel/explicit-layer-imports: reports a name a public file could only take from the admin layer', async () => {
    const messages = await lintVirtual('export const labels = useT();\n', 'layers/public/app/probe.ts')
    expectMessage(messages, 'kestrel/explicit-layer-imports', 'from a layer this file may not import from')
  })

  it('kestrel/explicit-layer-imports: reports a typeof use of an auto-imported value', async () => {
    const messages = await lintVirtual('export type Labels = ReturnType<typeof useT>;\n', 'layers/admin/app/probe.ts')
    expectMessage(messages, 'kestrel/explicit-layer-imports', '`useT` is used through auto-import')
  })

  it('kestrel/explicit-layer-imports: reports a name used only in a template', async () => {
    const code =
      '<script setup lang="ts">\nconst id = "x";\n</script>\n<template>\n  <p :title="id">{{ apiErrorDisplay(id) }}</p>\n</template>\n'
    const messages = await lintVirtual(code, 'layers/admin/app/components/Probe.vue')
    expectMessage(messages, 'kestrel/explicit-layer-imports', '`apiErrorDisplay` is used through auto-import')
  })

  it('kestrel/explicit-layer-imports: stays silent for an import, a local binding, a property, a template alias, a prop and other layers', async () => {
    const imported = await lintVirtual(
      "import { useT } from '#kestrel-admin/composables/useT';\nexport const labels = useT();\n",
      'layers/admin/app/probe.ts',
    )
    const local = await lintVirtual(
      'export function f(useT: () => number) {\n  return useT();\n}\n',
      'layers/admin/app/probe.ts',
    )
    const property = await lintVirtual('export const labels = { useT: 1 }.useT;\n', 'layers/admin/app/probe.ts')
    const slot = await lintVirtual(
      '<script setup lang="ts">\nimport { toApiError } from "#kestrel-core/app/utils/api-error";\nconst rows = [1];\n</script>\n<template>\n  <p v-for="useT in rows" :key="useT">{{ toApiError(useT) }}</p>\n</template>\n',
      'layers/admin/app/components/Probe.vue',
    )
    const core = await lintVirtual('export const labels = useT();\n', 'layers/core/app/probe.ts')
    const inline = await lintVirtual(
      '<script setup lang="ts">\ndefineProps<{ field: string }>();\n</script>\n<template>\n  <p>{{ field }}</p>\n</template>\n',
      'layers/admin/app/components/Probe.vue',
    )
    const named = await lintVirtual(
      '<script setup lang="ts">\ninterface Shape { field: string }\ndefineProps<Shape>();\n</script>\n<template>\n  <p>{{ field }}</p>\n</template>\n',
      'layers/admin/app/components/Probe.vue',
    )
    const runtime = await lintVirtual(
      '<script setup lang="ts">\ndefineProps({ field: String });\n</script>\n<template>\n  <p>{{ field }}</p>\n</template>\n',
      'layers/admin/app/components/Probe.vue',
    )
    for (const messages of [imported, local, property, slot, core, inline, named, runtime])
      expect(messages.some((m) => m.ruleId === 'kestrel/explicit-layer-imports')).toBe(false)
  })

  describe('type-aware rules (start a TypeScript project service each)', { timeout: 60_000 }, () => {
    it('kestrel/type-aware fires on layers/*/app/**', async () => {
      const messages = await lintFixtureFile('layers/public/app/__lint_fixtures__/type-aware.ts')
      expectMessage(messages, '@typescript-eslint/no-floating-promises', '')
    })

    it('kestrel/type-aware fires on layers/*/pipelines/**', async () => {
      const messages = await lintFixtureFile('layers/core/pipelines/__lint_fixtures__/type-aware-server.ts')
      expectMessage(messages, '@typescript-eslint/no-floating-promises', '')
    })

    it('kestrel/type-aware-no-object-in-text bans an object turned into text', async () => {
      const messages = await lintFixtureFile('layers/public/app/__lint_fixtures__/object-in-text.ts')
      expectMessage(messages, '@typescript-eslint/no-base-to-string', '')
    })

    it('kestrel/type-aware covers packages/create-kestrel/**', async () => {
      const messages = await lintFixtureFile('packages/create-kestrel/__lint_fixtures__/type-aware.ts')
      expectMessage(messages, '@typescript-eslint/no-floating-promises', '')
    })

    it('kestrel/type-aware covers .ts files directly in layers/core/', async () => {
      const messages = await lintFixtureFile('layers/core/lint-fixture-type-aware.ts')
      expectMessage(messages, '@typescript-eslint/no-floating-promises', '')
    })

    it('kestrel/type-aware reaches every tracked .ts and .vue file outside the exclusion list', async () => {
      const excluded = [
        /\.d\.ts$/,
        /^packages\/create-kestrel\/template\//,
        /^layers\/core\/upgrade\/__fixtures__\/[^/]+\//,
        /^packages\/create-kestrel\/(prompts\.test|scaffold\.e2e\.test|template\.test)\.ts$/,
      ]
      const tracked = execFileSync('git', ['ls-files', '*.ts', '*.vue'], { cwd: repoRoot, encoding: 'utf8' })
        .split('\n')
        .filter((file) => file !== '')
      const checked = tracked.filter((file) => !excluded.some((pattern) => pattern.test(file)))
      expect(checked).toContain('layers/core/upgrade/load.ts')
      const unchecked: string[] = []
      for (const file of checked) {
        const config: unknown = await fixtureEslint.calculateConfigForFile(file)
        const rules: unknown = typeof config === 'object' && config !== null ? Reflect.get(config, 'rules') : undefined
        const rule: unknown =
          typeof rules === 'object' && rules !== null
            ? Reflect.get(rules, '@typescript-eslint/no-floating-promises')
            : undefined
        const severity: unknown = Array.isArray(rule) ? rule[0] : rule
        if (severity !== 2 && severity !== 'error') unchecked.push(file)
      }
      expect(unchecked).toEqual([])
    })
  })

  it('kestrel/admin-api-routes: bans a path literal passed to the admin API client', async () => {
    const messages = await lintVirtual(
      "const api = useAdminApi();\nawait api('/users');\n",
      'layers/admin/app/composables/probe.ts',
    )
    expectMessage(messages, 'no-restricted-syntax', 'not a path literal')
  })

  it('kestrel/admin-api-routes: bans a hand-built route object', async () => {
    const messages = await lintVirtual(
      "export const call = { path: `/users/${'x'}`, method: 'DELETE' };\n",
      'layers/admin/app/actions/probe.ts',
    )
    expectMessage(messages, 'no-restricted-syntax', 'not from an object literal')
  })

  it('kestrel/admin-api-routes: bans a raw /api URL', async () => {
    const messages = await lintVirtual(
      'export const src = (id: string) => `/api/media/${id}/file`;\n',
      'layers/admin/app/components/probe.ts',
    )
    expectMessage(messages, 'no-restricted-syntax', 'apiUrl()')
  })

  it('kestrel/admin-api-routes: bans useApi() outside useAdminApi', async () => {
    const messages = await lintVirtual('const api = useApi();\n', 'layers/admin/app/components/probe.ts')
    expectMessage(messages, 'no-restricted-syntax', 'useAdminApi()')
  })

  it('kestrel/admin-api-routes: bans useApi() and a path literal inside a .vue <script setup> block', async () => {
    const code = `
<script setup lang="ts">
const api = useApi()
const status = await api('/admin/events/delivery')
</script>
`
    const messages = await lintVirtual(code, 'layers/admin/app/components/Probe.vue')
    expectMessage(messages, 'no-restricted-syntax', 'useAdminApi()')
    expectMessage(messages, 'no-restricted-syntax', 'not a path literal')
  })

  it('kestrel/admin-api-routes: leaves admin page routes alone', async () => {
    const messages = await lintVirtual(
      "await navigateTo('/admin/login');\nawait navigateTo({ path: '/admin/system', query: {} });\n",
      'layers/admin/app/pages/probe.ts',
    )
    expect(messages.filter((m) => m.ruleId === 'no-restricted-syntax')).toEqual([])
  })

  it('kestrel/admin-api-routes: bans a route built by spreading another route and overriding path', async () => {
    const messages = await lintVirtual(
      "const route = { ...LAYER_ROUTES.ready, path: '/users' };\n",
      'layers/admin/app/composables/probe.ts',
    )
    expectMessage(messages, 'no-restricted-syntax', 'spreading another route')
  })

  it('kestrel/admin-api-routes: bans importing useApi under a renamed local binding', async () => {
    const messages = await lintVirtual(
      "import { useApi as client } from '#kestrel-core/app/composables/useApi';\n",
      'layers/admin/app/composables/probe.ts',
    )
    expectMessage(messages, 'no-restricted-syntax', 'Do not import useApi')
  })

  it('kestrel/admin-api-routes: bans a raw $fetch call', async () => {
    const messages = await lintVirtual("await $fetch('/users');\n", 'layers/admin/app/composables/probe.ts')
    expectMessage(messages, 'no-restricted-syntax', 'never $fetch')
  })

  it('kestrel/admin-api-routes: bans $fetch.create', async () => {
    const messages = await lintVirtual(
      "const client = $fetch.create({ baseURL: '/api' });\n",
      'layers/admin/app/composables/probe.ts',
    )
    expectMessage(messages, 'no-restricted-syntax', 'never $fetch')
  })

  it('kestrel/admin-api-routes: bans useFetch()', async () => {
    const messages = await lintVirtual(
      "const { data } = useFetch('/api/users');\n",
      'layers/admin/app/composables/probe.ts',
    )
    expectMessage(messages, 'no-restricted-syntax', 'never $fetch')
  })

  it('kestrel/admin-api-routes: bans new XMLHttpRequest()', async () => {
    const messages = await lintVirtual('const xhr = new XMLHttpRequest();\n', 'layers/admin/app/composables/probe.ts')
    expectMessage(messages, 'no-restricted-syntax', 'never $fetch')
  })

  it('kestrel/admin-api-routes: bans a call through globalThis.$fetch', async () => {
    const messages = await lintVirtual("await globalThis.$fetch('/users');\n", 'layers/admin/app/composables/probe.ts')
    expectMessage(messages, 'no-restricted-syntax', 'never $fetch')
  })

  it('kestrel/admin-api-routes: bans globalThis.$fetch.create', async () => {
    const messages = await lintVirtual(
      "const client = globalThis.$fetch.create({ baseURL: '/api' });\n",
      'layers/admin/app/composables/probe.ts',
    )
    expectMessage(messages, 'no-restricted-syntax', 'never $fetch')
  })

  it('kestrel/admin-api-routes: bans a plain fetch() call', async () => {
    const messages = await lintVirtual("await fetch('/users');\n", 'layers/admin/app/composables/probe.ts')
    expectMessage(messages, 'no-restricted-syntax', 'never $fetch')
  })

  it('kestrel/admin-api-routes: allows $fetch.create inside admin-client.ts, which installs the interceptor', async () => {
    const messages = await lintVirtual(
      'globalThis.$fetch = globalThis.$fetch.create({});\n',
      'layers/admin/app/utils/admin-client.ts',
    )
    expect(messages.filter((m) => m.ruleId === 'no-restricted-syntax')).toEqual([])
  })

  it('kestrel/admin-api-routes: bans importing MOUNT_PATH outside the route-building files', async () => {
    const messages = await lintVirtual(
      "import { MOUNT_PATH } from '#kestrel-core/mount-path';\n",
      'layers/admin/app/composables/probe.ts',
    )
    expectMessage(messages, 'no-restricted-syntax', 'routing primitive')
  })

  it('kestrel/admin-api-routes: allows importing MOUNT_PATH inside utils/capabilities.ts', async () => {
    const messages = await lintVirtual(
      "import { MOUNT_PATH } from '#kestrel-core/mount-path';\n",
      'layers/admin/app/utils/capabilities.ts',
    )
    expect(messages.filter((m) => m.ruleId === 'no-restricted-syntax')).toEqual([])
  })
})

function lintScriptArguments(): string[] {
  const manifest: unknown = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8'))
  const scripts: unknown = typeof manifest === 'object' && manifest !== null ? Reflect.get(manifest, 'scripts') : null
  const lint: unknown = typeof scripts === 'object' && scripts !== null ? Reflect.get(scripts, 'lint') : null
  const command = /eslint\.js (.*?)(?: &&|$)/.exec(String(lint))
  if (command?.[1] === undefined) throw new Error('the lint script does not run eslint')
  return command[1].split(' ').filter((argument) => argument !== '.')
}

describe('pnpm lint', () => {
  it('holds a file of the playground to the layer boundaries', () => {
    const printed = execFileSync(
      process.execPath,
      [
        join(repoRoot, 'node_modules/eslint/bin/eslint.js'),
        ...lintScriptArguments(),
        '--print-config',
        'playground/shared/data.ts',
      ],
      { cwd: repoRoot, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
    )
    expect(printed).toContain('`as unknown as T` is banned')
    expect(printed).toContain('Relative imports must not cross a layer')
  })
})
