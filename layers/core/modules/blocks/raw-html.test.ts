import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { assertNoRawHtml, rawHtmlFiles, rawHtmlSinks, rawHtmlProblems } from './raw-html'

const REPO = fileURLToPath(new URL('../../../..', import.meta.url))

function sfc(template: string, script = ''): string {
  return [
    script ? `<script setup lang="ts">\n${script}\n</script>\n` : '',
    `<template>\n${template}\n</template>\n`,
  ].join('')
}

describe('rawHtmlSinks', () => {
  it('finds v-html with its line', () => {
    expect(rawHtmlSinks(sfc('  <div class="embed" v-html="code" />'))).toEqual([{ form: 'v-html', line: 2 }])
  })

  it('finds every template binding of innerHTML', () => {
    const sinks = rawHtmlSinks(
      sfc(['  <div :innerHTML="a" />', '  <div v-bind:innerHTML="b" />', '  <div .innerHTML="c" />'].join('\n')),
    )
    expect(sinks).toEqual([
      { form: ':innerHTML', line: 2 },
      { form: 'v-bind:innerHTML', line: 3 },
      { form: '.innerHTML', line: 4 },
    ])
  })

  it("finds an assignment to an element's innerHTML in the script, with the line in the file", () => {
    const script = [
      'const box = ref<HTMLElement | null>(null)',
      'onMounted(() => {',
      '  if (box.value) box.value.innerHTML = props.code',
      "  box.value!['innerHTML'] += '<hr>'",
      '})',
    ].join('\n')
    expect(rawHtmlSinks(sfc('  <div ref="box" />', script))).toEqual([
      { form: 'innerHTML assignment', line: 4 },
      { form: 'innerHTML assignment', line: 5 },
    ])
  })

  it('finds an assignment to outerHTML and a call of insertAdjacentHTML', () => {
    const script = [
      'onMounted(() => {',
      '  box.value.outerHTML = props.code',
      "  box.value?.insertAdjacentHTML('beforeend', props.code)",
      '})',
    ].join('\n')
    expect(rawHtmlSinks(sfc('  <div ref="box" />', script))).toEqual([
      { form: 'outerHTML assignment', line: 3 },
      { form: 'insertAdjacentHTML call', line: 4 },
    ])
  })

  it('finds an innerHTML key in the props of h() and createVNode()', () => {
    const script = [
      "const A = () => h('div', { class: 'a', innerHTML: props.code })",
      "const B = () => createVNode('div', { 'innerHTML': props.code })",
      "const C = () => h('div', { class: 'c' }, props.code)",
    ].join('\n')
    expect(rawHtmlSinks(sfc('  <A /><B /><C />', script))).toEqual([
      { form: 'innerHTML in h()', line: 2 },
      { form: 'innerHTML in createVNode()', line: 3 },
    ])
  })

  it('finds an innerHTML key in an object passed to v-bind, and leaves other v-bind objects alone', () => {
    expect(
      rawHtmlSinks(
        sfc(
          '  <div v-bind="{ id: \'x\', innerHTML: code }" />\n  <div v-bind="{ id: \'y\', title: code }" />\n  <div v-bind="attrs" />',
        ),
      ),
    ).toEqual([{ form: 'innerHTML in a v-bind object', line: 2 }])
  })

  it('parses a tsx script and finds an innerHTML JSX attribute and an assignment in it', () => {
    const source = [
      '<script setup lang="tsx">',
      'const Embed = () => <div innerHTML={props.code} />',
      'const set = (el: HTMLElement) => { el.innerHTML = props.code }',
      '</script>',
      '<template><Embed /></template>',
      '',
    ].join('\n')
    expect(rawHtmlSinks(source)).toEqual([
      { form: 'innerHTML JSX attribute', line: 2 },
      { form: 'innerHTML assignment', line: 3 },
    ])
  })

  it('parses a jsx script', () => {
    const source = [
      '<script setup lang="jsx">',
      'const Embed = () => <div innerHTML={code} />',
      '</script>',
      '<template><Embed /></template>',
      '',
    ].join('\n')
    expect(rawHtmlSinks(source)).toEqual([{ form: 'innerHTML JSX attribute', line: 2 }])
  })

  it('leaves an innerHTML key alone, as useHead takes it', () => {
    const script =
      "useHead(() => ({ style: [{ key: 'art', innerHTML: css.value }], script: [{ type: 'application/ld+json', innerHTML: JSON.stringify(data) }] }))"
    expect(rawHtmlSinks(sfc('  <div />', script))).toEqual([])
  })

  it('leaves text interpolation, other bindings and a commented-out v-html alone', () => {
    expect(
      rawHtmlSinks(
        sfc('  <!-- <div v-html="old" /> -->\n  <p :title="html">{{ html }}</p>\n  <KestrelRichtext :html="html" />'),
      ),
    ).toEqual([])
  })

  it("finds nothing in the template's and the playground's Prose block", () => {
    for (const file of ['packages/create-kestrel/template/app/blocks/Prose.vue', 'playground/app/blocks/Prose.vue']) {
      expect(rawHtmlSinks(readFileSync(`${REPO}/${file}`, 'utf8'))).toEqual([])
    }
  })
})

describe('rawHtmlFiles', () => {
  it('lists the .vue files under app/blocks, app/layouts and app/components/global, subfolders included', () => {
    const tree: Record<string, string[]> = {
      '/root/app/blocks': ['Hero.vue', 'Hero.webp', 'parts/Embed.vue'],
      '/root/app/layouts': ['default.vue'],
      '/root/app/components/global': ['NewsList.vue', 'notes.md'],
    }
    const list = (dir: string) => {
      const entries = tree[dir]
      if (entries === undefined) throw Object.assign(new Error('missing'), { code: 'ENOENT' })
      return entries
    }
    expect(rawHtmlFiles(['/root'], list)).toEqual([
      '/root/app/blocks/Hero.vue',
      '/root/app/blocks/parts/Embed.vue',
      '/root/app/components/global/NewsList.vue',
      '/root/app/layouts/default.vue',
    ])
  })
})

describe('rawHtmlProblems', () => {
  const files: Record<string, string> = {
    '/root/app/blocks/Embed.vue': sfc('  <div v-html="code" />'),
    '/root/app/blocks/Prose.vue': sfc('  <KestrelRichtext :html="body" />'),
    '/root/app/layouts/default.vue': sfc('  <div><slot /></div>', "useHead({ script: [{ innerHTML: '{}' }] })"),
    '/root/app/components/global/NewsList.vue': sfc('  <article :innerHTML="item.teaser" />'),
  }
  const list = (dir: string) =>
    Object.keys(files)
      .filter((file) => file.startsWith(`${dir}/`))
      .map((file) => file.slice(dir.length + 1))
  const read = (path: string) => files[path] ?? ''

  it('reports once per file that renders HTML itself, names the file and the line, and points at KestrelRichtext', () => {
    const warnings = rawHtmlProblems(['/root'], '/root', read, list)
    expect(warnings).toHaveLength(2)
    expect(warnings[0]).toContain('app/blocks/Embed.vue')
    expect(warnings[0]).toContain('v-html at line 2')
    expect(warnings[0]).toContain('<KestrelRichtext')
    expect(warnings[1]).toContain('app/components/global/NewsList.vue')
    expect(warnings[1]).toContain(':innerHTML at line 2')
  })

  it('fails the build with every file and line, and passes a project without raw HTML', () => {
    expect(() => assertNoRawHtml(['/root'], '/root', undefined, read, list)).toThrow(
      /app\/blocks\/Embed\.vue.*v-html at line 2[\s\S]*app\/components\/global\/NewsList\.vue.*:innerHTML at line 2/,
    )
    expect(() =>
      assertNoRawHtml(['/root'], '/root', undefined, () => sfc('  <KestrelRichtext :html="body" />'), list),
    ).not.toThrow()
    const reported: string[] = []
    expect(() => assertNoRawHtml(['/root'], '/root', (problem) => reported.push(problem), read, list)).not.toThrow()
    expect(reported).toHaveLength(2)
  })

  it("has nothing to say about the layer's own layers or the playground", () => {
    expect(
      rawHtmlProblems(
        [
          `${REPO}/playground`,
          `${REPO}/layers/public`,
          `${REPO}/layers/admin`,
          `${REPO}/layers/core`,
          `${REPO}/packages/create-kestrel/template`,
        ],
        REPO,
      ),
    ).toEqual([])
  })
})
