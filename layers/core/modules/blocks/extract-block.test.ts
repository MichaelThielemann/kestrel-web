import { describe, expect, it } from 'vitest'
import { blockSchema } from '../../block-schema'
import { blockNameFromFile, extractBlockDef } from './extract-block'

const sfc = (script: string, template = '<template><div /></template>') =>
  `<script setup lang="ts">\n${script}\n</script>\n\n${template}\n`

describe('blockNameFromFile', () => {
  it('kebab-cases the file name', () => {
    expect(blockNameFromFile('Hero.vue')).toBe('hero')
    expect(blockNameFromFile('BoxedContainer.vue')).toBe('boxed-container')
    expect(blockNameFromFile('SEOHeader.vue')).toBe('seo-header')
    expect(blockNameFromFile('Columns2Up.vue')).toBe('columns2-up')
  })
})

describe('extractBlockDef', () => {
  it('carries slot labels and rejects a label for an undeclared slot', () => {
    const block = extractBlockDef(
      sfc("defineBlock({ slots: ['left', 'right'], slotLabels: { left: { en: 'Left', de: 'Links' } } })"),
      'Columns.vue',
    )
    expect(block?.slotLabels).toEqual({ left: { en: 'Left', de: 'Links' } })
    expect(() =>
      extractBlockDef(sfc("defineBlock({ slots: ['left'], slotLabels: { middle: 'M' } })"), 'Columns.vue'),
    ).toThrow('Columns.vue: defineBlock\'s slotLabels names "middle", which is not in slots (left)')
    expect(() => extractBlockDef(sfc("defineBlock({ slots: ['left'], slotLabels: ['Left'] })"), 'Columns.vue')).toThrow(
      /"slotLabels" must be a literal object/,
    )
    expect(() => extractBlockDef(sfc("defineBlock({ slots: ['left'], slotLabels: 'Left' })"), 'Columns.vue')).toThrow(
      /"slotLabels" must be a literal object/,
    )
  })

  it('reads field factories and block metadata', () => {
    const block = extractBlockDef(
      sfc(`const props = defineProps({
  heading: textField({ required: true, label: { en: 'Heading', de: 'Überschrift' } }),
  image: mediaField({ accept: 'image' }),
  cta: linkField(),
})
defineBlock({ label: 'Hero', slots: ['default'], icon: 'image' })`),
      'Hero.vue',
    )

    expect(block).toEqual({
      name: 'hero',
      label: 'Hero',
      slots: ['default'],
      icon: 'image',
      fields: {
        heading: { type: 'text', required: true, unique: false, label: { en: 'Heading', de: 'Überschrift' } },
        image: { type: 'media', required: false, unique: false, single: true, options: { accept: 'image' } },
        cta: { type: 'link', required: false, unique: false },
      },
    })
  })

  it('defaults metadata away when defineBlock is absent', () => {
    const block = extractBlockDef(sfc('defineProps({ body: richtextField() })'), 'Prose.vue')
    expect(block).toEqual({ name: 'prose', fields: { body: { type: 'richtext', required: false, unique: false } } })
  })

  it('keeps the heading levels and formats of a richtext field as options', () => {
    const block = extractBlockDef(
      sfc("defineProps({ body: richtextField({ headings: [2, 3], formats: ['bold', 'link'] }) })"),
      'Prose.vue',
    )
    expect(block.fields.body).toEqual({
      type: 'richtext',
      required: false,
      unique: false,
      options: { headings: [2, 3], formats: ['bold', 'link'] },
    })
  })

  it('rejects an unknown richtext format or heading level, also inside a repeater', () => {
    expect(() =>
      extractBlockDef(sfc("defineProps({ body: richtextField({ formats: ['Bold'] }) })"), 'Prose.vue'),
    ).toThrow(/Prose\.vue: richtext field "body".*"Bold"/)
    expect(() =>
      extractBlockDef(sfc('defineProps({ body: richtextField({ headings: [2, 8] }) })'), 'Prose.vue'),
    ).toThrow(/"headings" names 8/)
    expect(() =>
      extractBlockDef(
        sfc("defineProps({ items: repeaterField({ fields: { note: richtextField({ formats: ['nope'] }) } }) })"),
        'List.vue',
      ),
    ).toThrow(/richtext field "note".*"nope"/)
  })

  it('keeps a JSON default on the field definition', () => {
    const block = extractBlockDef(
      sfc("defineProps({ ratio: choiceField({ default: '1-1', choices: [{ value: '1-1' }], display: 'buttons' }) })"),
      'Columns.vue',
    )
    expect(block.fields.ratio).toEqual({
      type: 'choice',
      required: false,
      unique: false,
      default: '1-1',
      options: { choices: [{ value: '1-1' }], display: 'buttons' },
    })
  })

  it('unwraps nested repeater sub-fields', () => {
    const block = extractBlockDef(
      sfc(
        'defineProps({ items: repeaterField({ fields: { title: textField({ required: true }), link: linkField() } }) })',
      ),
      'List.vue',
    )
    expect(block.fields.items).toEqual({
      type: 'repeater',
      required: false,
      unique: false,
      options: {
        fields: {
          title: { type: 'text', required: true, unique: false },
          link: { type: 'link', required: false, unique: false },
        },
      },
    })
  })

  it('maps relation options onto the relation descriptor', () => {
    const block = extractBlockDef(
      sfc("defineProps({ page: relationField({ collection: 'pages', labelField: 'title' }) })"),
      'Teaser.vue',
    )
    expect(block.fields.page).toEqual({
      type: 'relation',
      required: false,
      unique: false,
      single: true,
      relation: { collection: 'pages', many: false, labelField: 'title' },
    })
  })

  it('looks inside withDefaults', () => {
    const block = extractBlockDef(
      sfc('const props = withDefaults(defineProps({ heading: textField() }), {})'),
      'Hero.vue',
    )
    expect(Object.keys(block.fields)).toEqual(['heading'])
  })

  it('ignores display-only props that carry no field definition', () => {
    const block = extractBlockDef(sfc('defineProps({ heading: textField(), media: Object })'), 'Hero.vue')
    expect(Object.keys(block.fields)).toEqual(['heading'])
  })

  it('rejects an SFC without <script setup>', () => {
    expect(() => extractBlockDef('<template><div /></template>', 'Hero.vue')).toThrow(/<script setup>/)
  })

  it('rejects the type-only defineProps form', () => {
    expect(() => extractBlockDef(sfc('defineProps<{ heading?: string }>()'), 'Hero.vue')).toThrow(/defineProps\(\{/)
  })

  it('rejects an uncalled field factory', () => {
    expect(() => extractBlockDef(sfc('defineProps({ heading: textField })'), 'Hero.vue')).toThrow(/was not called/)
  })

  it('rejects a non-literal field argument', () => {
    expect(() =>
      extractBlockDef(
        sfc("import { LABEL } from './labels'\ndefineProps({ heading: textField({ label: LABEL }) })"),
        'Hero.vue',
      ),
    ).toThrow(/self-contained literals/)
  })

  it('rejects a function default', () => {
    expect(() => extractBlockDef(sfc('defineProps({ items: jsonField({ default: () => [] }) })'), 'Hero.vue')).toThrow(
      /JSON-serializable/,
    )
  })

  it('reports the file when <script setup> does not parse', () => {
    expect(() => extractBlockDef(sfc('const = )('), 'Hero.vue')).toThrow(/Hero\.vue: could not parse/)
  })

  it('reports the line of a parse error within the whole file', () => {
    const file =
      '<template>\n  <div />\n</template>\n\n<script setup lang="ts">\nconst ok = 1;\nconst = )(\n</script>\n'
    expect(() => extractBlockDef(file, 'Hero.vue')).toThrow(/Hero\.vue: could not parse <script setup> — .*\(7:/)
  })

  it('ignores a comment or string holding a script tag before the block', () => {
    const file = [
      '<!-- <script setup>const decoy = 1</script> -->',
      '<template><div title="<script setup>" /></template>',
      '<script setup lang="ts">',
      'defineProps({ heading: textField() })',
      '</script>',
      '',
    ].join('\n')
    expect(Object.keys(extractBlockDef(file, 'Hero.vue').fields)).toEqual(['heading'])
  })

  it('reads <script setup> next to a plain <script>', () => {
    const file =
      '<script lang="ts">\nexport default { inheritAttrs: false };\n</script>\n<script setup lang="ts">\ndefineProps({ heading: textField() })\n</script>\n<template><div /></template>\n'
    expect(Object.keys(extractBlockDef(file, 'Hero.vue').fields)).toEqual(['heading'])
    const reversed =
      '<script setup lang="ts">\ndefineProps({ heading: textField() })\n</script>\n<script lang="ts">\nexport default { inheritAttrs: false };\n</script>\n'
    expect(Object.keys(extractBlockDef(reversed, 'Hero.vue').fields)).toEqual(['heading'])
  })

  it('reads typescript syntax in <script setup lang="ts">', () => {
    const block = extractBlockDef(
      sfc('interface Local { a: string }\nconst label: string = "x"\ndefineProps({ heading: textField() })'),
      'Hero.vue',
    )
    expect(Object.keys(block.fields)).toEqual(['heading'])
  })

  it("fails with the parser's message on a malformed script block", () => {
    expect(() =>
      extractBlockDef('<script setup>\nconst a = 1\n</script>\n<script setup>\nconst b = 2\n</script>\n', 'Hero.vue'),
    ).toThrow(/^Hero\.vue: Single file component can contain only one <script setup> element \(4:/)
    expect(() => extractBlockDef('\n<script setup>\nconst a = 1\n', 'Hero.vue')).toThrow(
      /^Hero\.vue: Element is missing end tag\. \(2:1\)/,
    )
    expect(() => extractBlockDef('<script setup src="./x.ts"></script>\n', 'Hero.vue')).toThrow(
      /^Hero\.vue: <script setup> cannot use the "src" attribute/,
    )
  })

  it('rejects an SFC with only a plain <script>', () => {
    expect(() => extractBlockDef('<script>\nexport default {};\n</script>\n', 'Hero.vue')).toThrow(
      'Hero.vue: a block SFC must have a <script setup> block',
    )
  })

  it("normalizes defineBlock's imageSizes onto the block", () => {
    const block = extractBlockDef(
      sfc(
        "defineProps({ image: mediaField({ accept: 'image' }) })\ndefineBlock({ imageSizes: [{ name: 'content', width: 1200 }] })",
      ),
      'Image.vue',
    )
    expect(block.imageSizes).toEqual([{ name: 'content', width: 1200, fit: 'inside', format: 'webp', quality: 82 }])
  })

  it('omits imageSizes entirely when defineBlock declares none', () => {
    const block = extractBlockDef(
      sfc("defineProps({ heading: textField() })\ndefineBlock({ label: 'Hero' })"),
      'Hero.vue',
    )
    expect(block).not.toHaveProperty('imageSizes')
  })

  it('does not change the page-body schema when a block declares imageSizes', () => {
    const withoutSizes = extractBlockDef(
      sfc("defineProps({ image: mediaField({ accept: 'image' }) })\ndefineBlock({ icon: 'image' })"),
      'Image.vue',
    )
    const withSizes = extractBlockDef(
      sfc(
        "defineProps({ image: mediaField({ accept: 'image' }) })\ndefineBlock({ icon: 'image', imageSizes: [{ name: 'content', width: 1200 }] })",
      ),
      'Image.vue',
    )
    expect(blockSchema([withSizes])).toEqual(blockSchema([withoutSizes]))
  })

  it('keeps an absolute picker image as a URL string', () => {
    const block = extractBlockDef(sfc("defineBlock({ image: '/icons/hero.png' })"), 'Hero.vue')
    expect(block.image).toBe('/icons/hero.png')
    expect(block).not.toHaveProperty('imageFile')
  })

  it('keeps an http(s) picker image as a URL string', () => {
    const block = extractBlockDef(sfc("defineBlock({ image: 'https://cdn.example.com/hero.png' })"), 'Hero.vue')
    expect(block.image).toBe('https://cdn.example.com/hero.png')
    expect(block).not.toHaveProperty('imageFile')
  })

  it("resolves a relative picker image against the SFC's directory", () => {
    const block = extractBlockDef(sfc("defineBlock({ image: './Hero.png' })"), 'Hero.vue', '/root/app/blocks/Hero.vue')
    expect(block.imageFile).toBe('/root/app/blocks/Hero.png')
    expect(block).not.toHaveProperty('image')
  })

  it("resolves a parent-relative picker image against the SFC's directory", () => {
    const block = extractBlockDef(
      sfc("defineBlock({ image: '../images/hero.png' })"),
      'Hero.vue',
      '/root/app/blocks/Hero.vue',
    )
    expect(block.imageFile).toBe('/root/app/images/hero.png')
  })

  it('looks in the configured images directory rather than next to the SFC', () => {
    const exists = (path: string) => path === '/root/images/Hero.webp'
    const block = extractBlockDef(
      sfc('defineProps({})'),
      'Hero.vue',
      '/root/app/blocks/Hero.vue',
      exists,
      '/root/images',
    )
    expect(block.imageFile).toBe('/root/images/Hero.webp')
  })

  it('ignores a sibling image next to the SFC when an images directory is configured', () => {
    const exists = (path: string) => path === '/root/app/blocks/Hero.webp'
    const block = extractBlockDef(
      sfc('defineProps({})'),
      'Hero.vue',
      '/root/app/blocks/Hero.vue',
      exists,
      '/root/images',
    )
    expect(block).not.toHaveProperty('imageFile')
  })

  it("keeps defineBlock's description", () => {
    const block = extractBlockDef(
      sfc("defineBlock({ label: 'Hero', description: { en: 'A big banner', de: 'Ein großes Banner' } })"),
      'Hero.vue',
    )
    expect(block.description).toEqual({ en: 'A big banner', de: 'Ein großes Banner' })
  })

  it('omits description entirely when defineBlock declares none', () => {
    const block = extractBlockDef(sfc("defineBlock({ label: 'Hero' })"), 'Hero.vue')
    expect(block).not.toHaveProperty('description')
  })

  it("extracts defineBlock's tags", () => {
    const block = extractBlockDef(sfc("defineBlock({ label: 'Hero', tags: ['hero', 'marketing-2'] })"), 'Hero.vue')
    expect(block.tags).toEqual(['hero', 'marketing-2'])
  })

  it('omits tags entirely when defineBlock declares none', () => {
    const block = extractBlockDef(sfc("defineBlock({ label: 'Hero' })"), 'Hero.vue')
    expect(block).not.toHaveProperty('tags')
  })

  it('omits tags entirely when defineBlock declares an empty array', () => {
    const block = extractBlockDef(sfc("defineBlock({ label: 'Hero', tags: [] })"), 'Hero.vue')
    expect(block).not.toHaveProperty('tags')
  })

  it('extracts offered: false and leaves the key out otherwise', () => {
    expect(extractBlockDef(sfc("defineBlock({ label: 'Hero', offered: false })"), 'Hero.vue').offered).toBe(false)
    expect(extractBlockDef(sfc("defineBlock({ label: 'Hero', offered: true })"), 'Hero.vue')).not.toHaveProperty(
      'offered',
    )
    expect(extractBlockDef(sfc("defineBlock({ label: 'Hero' })"), 'Hero.vue')).not.toHaveProperty('offered')
  })

  it('rejects an offered that is no boolean naming the file', () => {
    expect(() => extractBlockDef(sfc("defineBlock({ offered: 'false' })"), 'Hero.vue')).toThrow(
      /^Hero\.vue: defineBlock's "offered" must be true or false$/,
    )
  })

  it('rejects a non-array tags declaration naming the file', () => {
    expect(() => extractBlockDef(sfc("defineBlock({ tags: 'hero' })"), 'Hero.vue')).toThrow(
      /Hero\.vue: defineBlock's "tags" must be a literal array of strings/,
    )
  })

  it('rejects a tag with uppercase letters naming the file', () => {
    expect(() => extractBlockDef(sfc("defineBlock({ tags: ['Hero'] })"), 'Hero.vue')).toThrow(
      /Hero\.vue: defineBlock tag "Hero" must match/,
    )
  })

  it('rejects a tag with a leading or trailing hyphen', () => {
    expect(() => extractBlockDef(sfc("defineBlock({ tags: ['-hero'] })"), 'Hero.vue')).toThrow(
      /must match \^\[a-z0-9\]/,
    )
  })

  it('rejects a non-string tag entry naming the file', () => {
    expect(() => extractBlockDef(sfc('defineBlock({ tags: [42] })'), 'Hero.vue')).toThrow(
      /Hero\.vue: defineBlock tag "42" must match/,
    )
  })

  it("extracts defineBlock's fieldLayout matching the literal", () => {
    const block = extractBlockDef(
      sfc(`defineProps({ title: textField(), subtitle: textField() })
defineBlock({ label: 'Hero', fieldLayout: [{ kind: 'row', fields: ['title', 'subtitle'], tracks: [1, 1] }] })`),
      'Hero.vue',
    )
    expect(block.fieldLayout).toEqual([{ kind: 'row', fields: ['title', 'subtitle'], tracks: [1, 1] }])
  })

  it('omits fieldLayout entirely when defineBlock declares none', () => {
    const block = extractBlockDef(
      sfc("defineProps({ title: textField() })\ndefineBlock({ label: 'Hero' })"),
      'Hero.vue',
    )
    expect(block).not.toHaveProperty('fieldLayout')
  })

  it('rejects a fieldLayout row naming an unknown field', () => {
    expect(() =>
      extractBlockDef(
        sfc(`defineProps({ title: textField() })
defineBlock({ fieldLayout: [{ kind: 'row', fields: ['nope'], tracks: [1] }] })`),
        'Hero.vue',
      ),
    ).toThrow(/Hero\.vue: defineBlock's fieldLayout names unknown field "nope"/)
  })

  it('rejects a fieldLayout that names the same field twice', () => {
    expect(() =>
      extractBlockDef(
        sfc(`defineProps({ title: textField() })
defineBlock({ fieldLayout: [{ kind: 'row', fields: ['title'], tracks: [1] }, { kind: 'row', fields: ['title'], tracks: [1] }] })`),
        'Hero.vue',
      ),
    ).toThrow(/Hero\.vue: defineBlock's fieldLayout names field "title" more than once/)
  })

  it('rejects a fieldLayout row whose tracks length does not match its fields length', () => {
    expect(() =>
      extractBlockDef(
        sfc(`defineProps({ title: textField(), subtitle: textField() })
defineBlock({ fieldLayout: [{ kind: 'row', fields: ['title', 'subtitle'], tracks: [1] }] })`),
        'Hero.vue',
      ),
    ).toThrow(/Hero\.vue: defineBlock's fieldLayout row "tracks" length must match "fields" length/)
  })

  it("validates fields inside a fieldLayout group's nested rows", () => {
    expect(() =>
      extractBlockDef(
        sfc(`defineProps({ title: textField() })
defineBlock({ fieldLayout: [{ kind: 'group', label: 'g', rows: [{ kind: 'row', fields: ['nope'], tracks: [1] }] }] })`),
        'Hero.vue',
      ),
    ).toThrow(/Hero\.vue: defineBlock's fieldLayout names unknown field "nope"/)
  })

  it("accepts fields inside a fieldLayout group's nested rows", () => {
    const block = extractBlockDef(
      sfc(`defineProps({ title: textField() })
defineBlock({ fieldLayout: [{ kind: 'group', label: 'g', rows: [{ kind: 'row', fields: ['title'], tracks: [1] }] }] })`),
      'Hero.vue',
    )
    expect(block.fieldLayout).toEqual([
      { kind: 'group', label: 'g', rows: [{ kind: 'row', fields: ['title'], tracks: [1] }] },
    ])
  })

  it('rejects a non-literal fieldLayout naming the file', () => {
    expect(() =>
      extractBlockDef(
        sfc(
          "import { LAYOUT } from './layout'\ndefineProps({ title: textField() })\ndefineBlock({ fieldLayout: LAYOUT })",
        ),
        'Hero.vue',
      ),
    ).toThrow(/Hero\.vue: could not evaluate the block declaration/)
  })

  it('names the file, the prop and the cause when the options of a field exclude each other', () => {
    const declared = (props: string) => () => extractBlockDef(sfc(`defineProps({ ${props} })`), 'Price.vue')
    expect(declared('title: textField(), amount: numberField({ integer: true, decimals: 2 })')).toThrow(
      /^Price\.vue: prop "amount": numberField: `integer: true` takes no decimal places, and `decimals` allows 2; drop `integer` or `decimals`$/,
    )
    expect(declared('"tags": choiceField({ choices: [], min: 2 })')).toThrow(
      /^Price\.vue: prop "tags": choiceField: `min` needs `multiple: true`$/,
    )
    expect(declared('rows: repeaterField({ fields: { size: numberField({ min: 2, max: 1 }) } })')).toThrow(
      /^Price\.vue: prop "rows": numberField: `min` 2 is above `max` 1/,
    )
  })

  it('sets source to the passed-in relative path', () => {
    const block = extractBlockDef(
      sfc('defineProps({ heading: textField() })'),
      'Hero.vue',
      '/root/app/blocks/Hero.vue',
      undefined,
      undefined,
      'app/blocks/Hero.vue',
    )
    expect(block.source).toBe('app/blocks/Hero.vue')
  })

  it('omits source entirely when none is passed in', () => {
    const block = extractBlockDef(sfc('defineProps({ heading: textField() })'), 'Hero.vue')
    expect(block).not.toHaveProperty('source')
  })
})

describe('extractBlockDef: fieldLayout completeness', () => {
  const row = (...fields: string[]) =>
    `{ kind: 'row', fields: [${fields.map((name) => `'${name}'`).join(', ')}], tracks: [${fields.map(() => 1).join(', ')}] }`
  const heroWith = (layout: string) =>
    sfc(
      `defineProps({ title: textField(), subtitle: textField({ required: true }) })\ndefineBlock({ fieldLayout: [${layout}] })`,
    )
  const extract = (script: string) =>
    extractBlockDef(script, 'Hero.vue', 'Hero.vue', undefined, undefined, undefined, () => undefined)

  it('throws with the file and the field name for a declared field the layout leaves out', () => {
    expect(() => extract(heroWith(row('title')))).toThrow(
      /^Hero\.vue: fieldLayout does not name "subtitle"\. .*Add it to the layout$/,
    )
  })

  it('throws without a warning callback as well', () => {
    expect(() => extractBlockDef(heroWith(row('title')), 'Hero.vue')).toThrow(/does not name "subtitle"/)
  })

  it('names every field the layout leaves out in one message', () => {
    expect(() =>
      extract(
        sfc(
          `defineProps({ a: textField(), b: textField(), c: textField() })\ndefineBlock({ fieldLayout: [${row('a')}] })`,
        ),
      ),
    ).toThrow(/does not name "b", "c"/)
  })

  it('accepts a layout that names every field, also inside a group', () => {
    expect(() =>
      extract(heroWith(`${row('title')}, { kind: 'group', label: 'g', rows: [${row('subtitle')}] }`)),
    ).not.toThrow()
  })

  it('accepts a block without a fieldLayout', () => {
    expect(() => extract(sfc('defineProps({ title: textField() })'))).not.toThrow()
  })

  it('throws for a repeater whose fieldLayout leaves out a sub-field, even when the block has no layout', () => {
    expect(() =>
      extract(
        sfc(
          `defineProps({ items: repeaterField({ fields: { caption: textField(), url: textField() }, fieldLayout: [${row('caption')}] }) })`,
        ),
      ),
    ).toThrow(/^Hero\.vue: the fieldLayout of repeater "items" does not name "url"/)
  })

  it('accepts a complete repeater layout and a repeater without one', () => {
    const complete = sfc(
      `defineProps({ items: repeaterField({ fields: { caption: textField() }, fieldLayout: [${row('caption')}] }), more: repeaterField({ fields: { caption: textField() } }) })`,
    )
    expect(extract(complete).fields.items?.type).toBe('repeater')
  })

  it('hands the message to onLayoutGap instead of throwing, and returns the block', () => {
    const gaps: string[] = []
    const block = extractBlockDef(
      heroWith(row('title')),
      'Hero.vue',
      'Hero.vue',
      undefined,
      undefined,
      undefined,
      undefined,
      (message) => gaps.push(message),
    )
    expect(gaps).toEqual([expect.stringMatching(/^Hero\.vue: fieldLayout does not name "subtitle"/)])
    expect(Object.keys(block.fields)).toEqual(['title', 'subtitle'])
  })

  it('follows repeaters nested in repeaters', () => {
    const inner = `repeaterField({ fields: { a: textField(), b: textField() }, fieldLayout: [${row('a')}] })`
    expect(() =>
      extract(
        sfc(`defineProps({ outer: repeaterField({ fields: { inner: ${inner} }, fieldLayout: [${row('inner')}] }) })`),
      ),
    ).toThrow(/repeater "outer\.inner" does not name "b"/)
  })
})

describe('extractBlockDef: props without a field factory', () => {
  const collect = (script: string) => {
    const messages: string[] = []
    const block = extractBlockDef(sfc(script), 'Quote.vue', 'Quote.vue', undefined, undefined, undefined, (message) =>
      messages.push(message),
    )
    return { block, messages }
  }

  it('warns once with the file and the prop names when a block has props but no field', () => {
    const { block, messages } = collect('defineProps({ quote: String, author: String })')
    expect(messages).toEqual([
      'Quote.vue: props "quote", "author" carry no field factory — the block has no editable fields. Give each prop editors should fill a field factory such as `textField()`.',
    ])
    expect(block.fields).toEqual({})
  })

  it('names the array entries of the array form of defineProps', () => {
    const { messages } = collect("defineProps(['quote', 'author'])")
    expect(messages).toEqual([
      'Quote.vue: props "quote", "author" carry no field factory — the block has no editable fields. Give each prop editors should fill a field factory such as `textField()`.',
    ])
  })

  it('does not warn when the block has a field next to a display-only prop', () => {
    expect(collect('defineProps({ heading: textField(), media: Object })').messages).toEqual([])
  })

  it('does not warn for a block without props', () => {
    expect(collect('defineProps({})').messages).toEqual([])
    expect(collect("defineBlock({ label: 'Divider' })").messages).toEqual([])
  })

  it('extracts the same block without a warning callback', () => {
    expect(() => extractBlockDef(sfc('defineProps({ quote: String })'), 'Quote.vue')).not.toThrow()
  })
})

describe('extractBlockDef: media field accept', () => {
  const collect = (script: string) => {
    const messages: string[] = []
    const block = extractBlockDef(sfc(script), 'Clip.vue', 'Clip.vue', undefined, undefined, undefined, (message) =>
      messages.push(message),
    )
    return { block, messages }
  }

  it('fails, naming the file and the field, for a list entry that is not a media type', () => {
    expect(() => collect("defineProps({ clip: mediaField({ accept: ['video/*', '.mp4'] }) })")).toThrow(
      'Clip.vue: media field "clip": accept entry ".mp4" is not a media type',
    )
    expect(() => collect('defineProps({ clip: mediaField({ accept: [] }) })')).toThrow(
      'Clip.vue: media field "clip": accept must name at least one media type',
    )
  })

  it('fails for a bad entry of a media field inside a repeater', () => {
    const script = "defineProps({ slides: repeaterField({ fields: { clip: mediaField({ accept: ['*/*'] }) } }) })"
    expect(() => collect(script)).toThrow('Clip.vue: media field "clip": accept entry "*/*"')
  })

  it('keeps a single string other than the shorthands, taken as any, and warns with the array form', () => {
    const { block, messages } = collect("defineProps({ clip: mediaField({ accept: 'video' }) })")
    expect(block.fields.clip?.options).toEqual({ accept: 'video' })
    expect(messages).toEqual([
      'Clip.vue: media field "clip": accept "video" is taken as "any", so the field takes every file – write a list of media types such as accept: ["video/*"] to limit it',
    ])
  })

  it('does not warn for a list or a shorthand', () => {
    expect(
      collect(
        "defineProps({ clip: mediaField({ accept: ['video/mp4', 'video/webm'] }), poster: mediaField({ accept: 'image' }) })",
      ).messages,
    ).toEqual([])
  })
})
