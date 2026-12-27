import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const APP = fileURLToPath(new URL('../', import.meta.url))
const COMPONENTS = join(APP, 'components')
const TITLE_ATTRIBUTE = /^(?:(?:v-bind)?:|\.)?title(?:\.[a-z]+)*$/
const TITLE_PROP = /\btitle\??\s*:/
const NAMED_BY_TITLE = new Set(['iframe'])
const TITLE_KEY = /[{,]\s*['"]?title['"]?\s*(?:[:,}])/
const RENDER_TITLE = /\bh\(\s*[^,()]+,\s*\{[^}]*[{,]?\s*['"]?\btitle['"]?\s*[:,}]/
const SET_TITLE = /setAttribute\(\s*['"]title['"]/

interface TitledTag {
  tag: string
  attribute: string
}

interface ParsedTag {
  tag: string
  attributes: { name: string; value: string }[]
}

function withoutBlocks(source: string): string {
  return source.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '')
}

function tags(template: string): ParsedTag[] {
  const found: ParsedTag[] = []
  const open = /<([A-Za-z][\w.:-]*)/g
  let match: RegExpExecArray | null
  while ((match = open.exec(template))) {
    const attributes: ParsedTag['attributes'] = []
    let i = match.index + match[0].length
    while (i < template.length && template[i] !== '>') {
      if (/\s|\//.test(template[i]!)) {
        i += 1
        continue
      }
      const start = i
      while (i < template.length && !/[\s=>/]/.test(template[i]!)) i += 1
      const name = template.slice(start, i)
      let value = ''
      if (template[i] === '=') {
        i += 1
        const valueStart = i
        const quote = template[i]
        if (quote === '"' || quote === "'") i = template.indexOf(quote, i + 1) + 1 || template.length
        else while (i < template.length && !/[\s>]/.test(template[i]!)) i += 1
        value = template.slice(valueStart, i)
      }
      attributes.push({ name, value })
    }
    found.push({ tag: match[1]!, attributes })
    open.lastIndex = i
  }
  return found
}

function titledTags(template: string): TitledTag[] {
  return tags(template).flatMap(({ tag, attributes }) =>
    attributes
      .filter(({ name, value }) => TITLE_ATTRIBUTE.test(name) || (name === 'v-bind' && TITLE_KEY.test(value)))
      .map(({ name }) => ({ tag, attribute: name })),
  )
}

function componentName(file: string): string {
  const parts = relative(COMPONENTS, file)
    .replace(/\.vue$/, '')
    .split(/[\\/]/)
  return `Kestrel${parts.map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join('')}`
}

function vueFiles(): string[] {
  return readdirSync(APP, { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.vue'))
    .map((name) => join(APP, name))
}

function componentsWithTitleProp(): Set<string> {
  return new Set(
    vueFiles()
      .filter((file) => file.startsWith(COMPONENTS))
      .filter((file) => {
        const script = /<script[^>]*>([\s\S]*?)<\/script>/.exec(readFileSync(file, 'utf8'))?.[1] ?? ''
        const props = /defineProps(?:<([\s\S]*?)>\s*\(|\(\{([\s\S]*?)\}\))/.exec(script)
        return TITLE_PROP.test(`${props?.[1] ?? ''}${props?.[2] ?? ''}`)
      })
      .map(componentName),
  )
}

function sourceFiles(): string[] {
  return readdirSync(APP, { recursive: true, encoding: 'utf8' })
    .filter((name) => /\.(?:ts|vue)$/.test(name) && !name.endsWith('.test.ts'))
    .map((name) => join(APP, name))
}

function scriptTitles(source: string): string[] {
  const code = source.replace(/<template[\s\S]*<\/template>/, '')
  return [
    RENDER_TITLE.test(code) ? 'h() with a title key' : '',
    SET_TITLE.test(code) ? "setAttribute('title')" : '',
  ].filter(Boolean)
}

function offenders(): string[] {
  const owners = componentsWithTitleProp()
  const inTemplates = vueFiles().flatMap((file) =>
    titledTags(withoutBlocks(readFileSync(file, 'utf8')))
      .filter(({ tag }) => !owners.has(tag) && !NAMED_BY_TITLE.has(tag))
      .map(({ tag, attribute }) => `${relative(APP, file)}: <${tag} ${attribute}>`),
  )
  const inScripts = sourceFiles().flatMap((file) =>
    scriptTitles(readFileSync(file, 'utf8')).map((what) => `${relative(APP, file)}: ${what}`),
  )
  return [...inTemplates, ...inScripts]
}

describe('admin native title attribute', () => {
  it('finds a title on an element, on a component and across lines', () => {
    expect(titledTags('<span title="a" /><NuxtLink :title="t(\'x\')">x</NuxtLink>')).toEqual([
      { tag: 'span', attribute: 'title' },
      { tag: 'NuxtLink', attribute: ':title' },
    ])
    expect(
      titledTags(
        '<KestrelUiButton\n  variant="icon"\n  :title="a > b ? c : d"\n  @click="() => go()"\n>x</KestrelUiButton>',
      ),
    ).toEqual([{ tag: 'KestrelUiButton', attribute: ':title' }])
    expect(titledTags('<a :title.attr="x" /><b .title="y" /><i v-bind:title="z" />')).toEqual([
      { tag: 'a', attribute: ':title.attr' },
      { tag: 'b', attribute: '.title' },
      { tag: 'i', attribute: 'v-bind:title' },
    ])
  })

  it('ignores attributes that merely contain the word and values that mention it', () => {
    expect(
      titledTags('<a aria-label="title" data-title="x" :heading="title" @click="title = 1">title="x"</a>'),
    ).toEqual([])
  })

  it('finds a title key in a v-bind object and a title set from a script', () => {
    expect(titledTags("<button v-bind=\"{ title: t('x'), type: 'button' }\" />")).toEqual([
      { tag: 'button', attribute: 'v-bind' },
    ])
    expect(titledTags('<button v-bind="{ type: \'button\' }" />')).toEqual([])
    expect(scriptTitles("h('button', { title: 'x' })")).toEqual(['h() with a title key'])
    expect(scriptTitles("el.setAttribute('title', 'x')")).toEqual(["setAttribute('title')"])
    expect(scriptTitles("h('button', { type: 'button' }, title)")).toEqual([])
  })

  it('reads the title prop of a component from its props declaration', () => {
    const owners = componentsWithTitleProp()
    expect(owners.has('KestrelUiDialog')).toBe(true)
    expect(owners.has('KestrelUiButton')).toBe(false)
    expect(owners.has('KestrelUiAlert')).toBe(false)
  })

  it('reaches editors through visible text, a tooltip or an accessible name, never a native title attribute', () => {
    expect(offenders()).toEqual([])
  })
})
