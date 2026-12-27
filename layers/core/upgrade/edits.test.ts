import { describe, expect, it } from 'vitest'
import { applyEdits } from '@michaelthielemann/kestrel-upgrade/codemods'
import type { Edit } from '@michaelthielemann/kestrel-upgrade/codemods'
import {
  addDependenciesMaxAge,
  addModuleEntryConfigProperty,
  setDependenciesRender,
  setModuleEntryConfigProperties,
  setPresetModuleConfigOverride,
} from './edits'

const FILE = '/fake/kestrel.config.ts'
const USE = '@michaelthielemann/kestrel-delivery-static'

function patched(source: string): string {
  const edit = addModuleEntryConfigProperty(FILE, source, USE, 'dependencies', 'dependencies: { render: "background" }')
  expect(edit).toBeDefined()
  const { text, conflicted } = applyEdits(source, [edit!])
  expect(conflicted).toEqual([])
  return text
}

function applyEdit(source: string, edit: Edit | undefined): string {
  expect(edit).toBeDefined()
  const { text, conflicted } = applyEdits(source, [edit!])
  expect(conflicted).toEqual([])
  return text
}

describe('addModuleEntryConfigProperty', () => {
  it('adds a comma before the new property when config has none yet and no trailing comma (single line)', () => {
    const source = `const modules = [{ use: "${USE}", config: { types: { pages: {} } } }];\n`
    expect(patched(source)).toContain('config: { types: { pages: {} }, dependencies: { render: "background" } }')
  })

  it('does not double the comma when config already ends in a trailing comma (single line)', () => {
    const source = `const modules = [{ use: "${USE}", config: { types: { pages: {} }, } }];\n`
    const text = patched(source)
    expect(text).not.toMatch(/,\s*,/)
    expect(text).toContain('config: { types: { pages: {} }, dependencies: { render: "background" } }')
  })

  it('adds a comma before the new property when config has none yet and no trailing comma (multi-line)', () => {
    const source = `const modules = [\n  {\n    use: "${USE}",\n    config: {\n      types: { pages: {} }\n    }\n  },\n];\n`
    const text = patched(source)
    expect(text).not.toMatch(/,\s*,/)
    expect(text).toContain('types: { pages: {} },\n      dependencies: { render: "background" },\n    }')
  })

  it('does not double the comma when config already ends in a trailing comma, across a line break (multi-line)', () => {
    const source = `const modules = [\n  {\n    use: "${USE}",\n    config: {\n      llms: { full: false },\n    }\n  },\n];\n`
    const text = patched(source)
    expect(text).not.toMatch(/,\s*,/)
    expect(text).toContain('llms: { full: false },\n      dependencies: { render: "background" },\n    }')
  })

  it('adds a whole config property, without doubling a comma the entry already ends in', () => {
    const source = `const modules = [\n  {\n    use: "${USE}",\n  },\n];\n`
    const text = patched(source)
    expect(text).not.toMatch(/,\s*,/)
    expect(text).toContain('use: "@michaelthielemann/kestrel-delivery-static",')
    expect(text).toContain('config: { dependencies: { render: "background" } }')
  })

  it('adds a whole config property with its own comma when the entry has no trailing comma yet', () => {
    const source = `const modules = [{ use: "${USE}" }];\n`
    expect(patched(source)).toContain(
      'use: "@michaelthielemann/kestrel-delivery-static", config: { dependencies: { render: "background" } }',
    )
  })
})

describe('setModuleEntryConfigProperties (multi-line, with and without a trailing comma)', () => {
  const QUEUE = '@michaelthielemann/kestrel-events-queue'
  const props = [{ key: 'lanes', text: 'lanes: { pages: ["republishOutput"] }' }]

  it('adds a comma before the new property when the config has none yet', () => {
    const source = `const modules = [\n  {\n    use: "${QUEUE}",\n    config: {\n      relayPipelines: ["publishPage"]\n    }\n  },\n];\n`
    const text = applyEdit(source, setModuleEntryConfigProperties(FILE, source, QUEUE, props)?.edit)
    expect(text).not.toMatch(/,\s*,/)
    expect(text).toContain('relayPipelines: ["publishPage"],\n      lanes: { pages: ["republishOutput"] },\n    }')
  })

  it('does not double the comma when the config already ends in one', () => {
    const source = `const modules = [\n  {\n    use: "${QUEUE}",\n    config: {\n      relayPipelines: ["publishPage"],\n    }\n  },\n];\n`
    const text = applyEdit(source, setModuleEntryConfigProperties(FILE, source, QUEUE, props)?.edit)
    expect(text).not.toMatch(/,\s*,/)
    expect(text).toContain('relayPipelines: ["publishPage"],\n      lanes: { pages: ["republishOutput"] },\n    }')
  })
})

describe('setPresetModuleConfigOverride (multi-line presetModuleConfig() call)', () => {
  it('adds a comma before the new overrides property when the call has none yet', () => {
    const source = `const modules = presetModuleConfig({\n  dataDir,\n  features\n});\n`
    const text = applyEdit(
      source,
      setPresetModuleConfigOverride(FILE, source, USE, 'dependencies', 'dependencies: { render: "events" }'),
    )
    expect(text).not.toMatch(/,\s*,/)
    expect(text).toContain(
      'features,\n  overrides: { "@michaelthielemann/kestrel-delivery-static": { dependencies: { render: "events" } } },\n}',
    )
  })

  it('does not double the comma when the call already ends in one', () => {
    const source = `const modules = presetModuleConfig({\n  dataDir,\n  features,\n});\n`
    const text = applyEdit(
      source,
      setPresetModuleConfigOverride(FILE, source, USE, 'dependencies', 'dependencies: { render: "events" }'),
    )
    expect(text).not.toMatch(/,\s*,/)
    expect(text).toContain(
      'features,\n  overrides: { "@michaelthielemann/kestrel-delivery-static": { dependencies: { render: "events" } } },\n}',
    )
  })
})

describe('addDependenciesMaxAge', () => {
  const add = (source: string) => addDependenciesMaxAge(FILE, source, USE, 86400)

  it('adds the key to a single-line dependencies object', () => {
    const source = `const modules = [{ use: "${USE}", config: { types: { pages: {} }, dependencies: { render: "background", rendererReadsDocument: true } } }];\n`
    expect(applyEdit(source, add(source))).toContain(
      'dependencies: { render: "background", rendererReadsDocument: true, maxAgeSeconds: 86400 } }',
    )
  })

  it("keeps a multi-line object's layout and does not double its trailing comma", () => {
    const source = `const modules = [\n  {\n    use: "${USE}",\n    config: {\n      dependencies: {\n        render: "events",\n        maxAttempts: 5,\n      },\n    },\n  },\n];\n`
    const text = applyEdit(source, add(source))
    expect(text).not.toMatch(/,\s*,/)
    expect(text).toContain('maxAttempts: 5,\n        maxAgeSeconds: 86400,\n      },')
  })

  it('adds nothing when the key is set, even to null, when dependencies spreads another object, or when there is no literal dependencies', () => {
    expect(
      add(`const m = [{ use: "${USE}", config: { dependencies: { render: "background", maxAgeSeconds: null } } }];\n`),
    ).toBeUndefined()
    expect(
      add(`const m = [{ use: "${USE}", config: { dependencies: { ...shared, render: "background" } } }];\n`),
    ).toBeUndefined()
    expect(add(`const m = [{ use: "${USE}", config: { dependencies } }];\n`)).toBeUndefined()
    expect(add(`const m = [{ use: "${USE}", config: {} }];\n`)).toBeUndefined()
    expect(add(`const m = [{ use: "other", config: { dependencies: {} } }];\n`)).toBeUndefined()
  })
})

describe('an insertion keeps the comments after the last property', () => {
  const QUEUE = '@michaelthielemann/kestrel-events-queue'
  const lanes = [{ key: 'lanes', text: 'lanes: {}' }]

  it('keeps an inline block comment in a single-line object, with and without a trailing comma', () => {
    const bare = `const m = [{ use: "${USE}", config: { dependencies: { render: "background" /* keep */ } } }];\n`
    const text = applyEdit(bare, addDependenciesMaxAge(FILE, bare, USE, 86400))
    expect(text).toContain('dependencies: { render: "background", maxAgeSeconds: 86400 /* keep */ }')

    const comma = `const m = [{ use: "${USE}", config: { dependencies: { render: "background", /* keep */ } } }];\n`
    const withComma = applyEdit(comma, addDependenciesMaxAge(FILE, comma, USE, 86400))
    expect(withComma).toContain('/* keep */')
    expect(withComma).not.toMatch(/,\s*,/)
    expect(withComma).toContain('maxAgeSeconds: 86400')
  })

  it('keeps a line comment behind the last property and a comment of its own line, in a multi-line object', () => {
    const source = `const m = [\n  {\n    use: "${USE}",\n    config: {\n      dependencies: {\n        render: "background" // the mode\n        // the end\n      },\n    },\n  },\n];\n`
    const text = applyEdit(source, addDependenciesMaxAge(FILE, source, USE, 86400))
    expect(text).toContain(
      'render: "background", // the mode\n        maxAgeSeconds: 86400,\n        // the end\n      },',
    )
  })

  it('keeps a line comment behind the trailing comma of the last property', () => {
    const source = `const m = [\n  {\n    use: "${USE}",\n    config: {\n      dependencies: {\n        render: "background", // the mode\n      },\n    },\n  },\n];\n`
    const text = applyEdit(source, addDependenciesMaxAge(FILE, source, USE, 86400))
    expect(text).toContain('render: "background", // the mode\n        maxAgeSeconds: 86400,\n      },')
  })

  it('keeps the comments in the config object when other properties are added to it', () => {
    const source = `const m = [\n  {\n    use: "${QUEUE}",\n    config: {\n      relayPipelines: ["publishPage"] /* inline */, // line\n      // closing note\n    },\n  },\n];\n`
    const text = applyEdit(source, setModuleEntryConfigProperties(FILE, source, QUEUE, lanes)?.edit)
    expect(text).toContain(
      'relayPipelines: ["publishPage"] /* inline */, // line\n      lanes: {},\n      // closing note\n    },',
    )

    const single = `const m = [{ use: "${QUEUE}", config: { relayPipelines: [] /* inline */ } }];\n`
    expect(applyEdit(single, setModuleEntryConfigProperties(FILE, single, QUEUE, lanes)?.edit)).toContain(
      'relayPipelines: [], lanes: {} /* inline */ }',
    )

    const added = `const m = [{ use: "${USE}", config: { types: {} /* inline */ } }];\n`
    expect(patched(added)).toContain('types: {}, dependencies: { render: "background" } /* inline */ }')
  })

  it('keeps the comments next to a render that is added to an existing dependencies object', () => {
    const source = `const m = [{ use: "${USE}", config: { dependencies: { rendererReadsDocument: true /* keep */ } } }];\n`
    const text = applyEdit(source, setDependenciesRender(FILE, source, USE, 'events', 'dependencies: {}'))
    expect(text).toContain('rendererReadsDocument: true, render: "events" /* keep */ }')
  })
})

describe('setModuleEntryConfigProperties reports what it writes', () => {
  const QUEUE = '@michaelthielemann/kestrel-events-queue'
  const properties = [
    { key: 'relayPipelines', text: 'relayPipelines: []' },
    { key: 'lanes', text: 'lanes: {}' },
  ]

  it('lists only the properties the config object does not name', () => {
    const source = `const m = [{ use: "${QUEUE}", config: { ...shared, relayPipelines: ["publishPage"] } }];\n`
    const result = setModuleEntryConfigProperties(FILE, source, QUEUE, properties)
    expect(result?.written.map((p) => p.key)).toEqual(['lanes'])
    expect(applyEdit(source, result?.edit)).toBe(
      `const m = [{ use: "${QUEUE}", config: { ...shared, relayPipelines: ["publishPage"], lanes: {} } }];\n`,
    )
  })

  it('lists every property when the entry gets a config of its own', () => {
    const source = `const m = [{ use: "${QUEUE}" }];\n`
    expect(setModuleEntryConfigProperties(FILE, source, QUEUE, properties)?.written.map((p) => p.key)).toEqual([
      'relayPipelines',
      'lanes',
    ])
  })

  it('returns nothing when every property is there', () => {
    const source = `const m = [{ use: "${QUEUE}", config: { relayPipelines: [], lanes: {} } }];\n`
    expect(setModuleEntryConfigProperties(FILE, source, QUEUE, properties)).toBeUndefined()
  })
})
