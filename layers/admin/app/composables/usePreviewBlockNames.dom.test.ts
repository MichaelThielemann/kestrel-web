import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import { useAdminLang } from '#kestrel-admin/composables/useAdminLang'
import type { BlockNode } from '#kestrel-admin/types/api'
import type { PreviewBlockNames } from '#kestrel-core/app/utils/preview-channel'
import { usePreviewBlockNames } from './usePreviewBlockNames'

vi.mock('#kestrel-admin/composables/useBlocks', async () => {
  const { ref } = await import('vue')
  return {
    useBlocks: () => ({
      blocks: ref([
        { name: 'gallery', label: { en: 'Gallery', de: 'Galerie' }, fields: { caption: { type: 'text' } } },
        {
          name: 'columns',
          label: { en: 'Columns', de: 'Spalten' },
          fields: {},
          slots: ['left', 'right'],
          slotLabels: {
            left: { en: 'Left column', de: 'Linke Spalte' },
            right: { en: 'Right column', de: 'Rechte Spalte' },
          },
        },
        { name: 'hero', label: { en: 'Hero', de: 'Hero' }, fields: {}, slots: ['default'] },
      ]),
    }),
  }
})

async function namesOf(nodes: BlockNode[], lang: string): Promise<PreviewBlockNames> {
  let names: PreviewBlockNames | undefined
  useAdminLang().value = lang
  await nextTick()
  const wrapper = await mountSuspended(
    defineComponent({
      setup() {
        names = usePreviewBlockNames()(nodes)
        return () => h('div')
      },
    }),
  )
  wrapper.unmount()
  return names!
}

describe('the name of the button that selects a block in the preview', () => {
  it('is the type and the place of the block, so that equal blocks differ, in the language of the admin', async () => {
    const nodes = [
      { id: 'a', type: 'gallery', props: {} },
      { id: 'b', type: 'gallery', props: {} },
    ]
    expect((await namesOf(nodes, 'de')).markers).toEqual({ a: 'Galerie, Position 1', b: 'Galerie, Position 2' })
    expect((await namesOf(nodes, 'en')).markers).toEqual({ a: 'Gallery, position 1', b: 'Gallery, position 2' })
  })

  it('takes the alias of a block and never its content', async () => {
    const nodes = [
      { id: 'a', type: 'gallery', alias: 'Team', props: {} },
      { id: 'b', type: 'gallery', props: { caption: 'Summer party' } },
    ]
    expect((await namesOf(nodes, 'en')).markers).toEqual({ a: 'Gallery – Team, position 1', b: 'Gallery, position 2' })
  })

  it('says where a nested block sits, with the slot where its parent has several', async () => {
    const gallery = (id: string): BlockNode => ({ id, type: 'gallery', props: {} })
    const nodes: BlockNode[] = [
      {
        id: 'h',
        type: 'hero',
        props: {},
        slots: {
          default: [{ id: 'c', type: 'columns', props: {}, slots: { left: [gallery('l')], right: [gallery('r')] } }],
        },
      },
    ]
    expect((await namesOf(nodes, 'en')).markers).toMatchObject({
      c: 'Columns, position 1, in Hero, position 1',
      l: 'Gallery, position 1, in Columns, position 1, Left column, in Hero, position 1',
      r: 'Gallery, position 1, in Columns, position 1, Right column, in Hero, position 1',
    })
  })

  it('puts each slot behind the block it belongs to', async () => {
    const columns = (id: string, slots: Record<string, BlockNode[]>): BlockNode => ({
      id,
      type: 'columns',
      props: {},
      slots,
    })
    const nodes = [columns('o', { right: [columns('i', { left: [{ id: 'g', type: 'gallery', props: {} }] })] })]
    expect((await namesOf(nodes, 'en')).markers?.g).toBe(
      'Gallery, position 1, in Columns, position 1, Left column, in Columns, position 1, Right column',
    )
  })

  it('says that a block is hidden, itself or with a block around it', async () => {
    const nodes: BlockNode[] = [
      { id: 'h', type: 'hero', hidden: true, props: {}, slots: { default: [{ id: 'g', type: 'gallery', props: {} }] } },
    ]
    expect((await namesOf(nodes, 'en')).markers).toEqual({
      h: 'Hero, position 1, Hidden',
      g: 'Gallery, position 1, in Hero, position 1, hidden with its parent block',
    })
  })
})
