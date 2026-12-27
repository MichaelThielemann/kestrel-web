import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import { interpolate } from '#kestrel-admin/composables/useT'
import type { LimitPlace } from '../composables/useLimitPlaces'
import EditorLimitNotice from './EditorLimitNotice.vue'

const SHORTER = 'Shorten the text.'
const OTHER_FILE = 'Choose another file.'
const place: LimitPlace = {
  key: '/title',
  way: ['title'],
  place: '/title',
  where: 'Title',
  message: 'Too many\nFix: Delete rows.',
  kind: 'limit',
  blocking: false,
  field: 'title',
  fieldLabel: 'Title',
  pointer: '/title',
  hiddenBy: [],
}

describe('EditorLimitNotice', () => {
  it('says that the last limit is cleared as soon as it is, for six seconds', async () => {
    vi.useFakeTimers()
    onTestFinished(() => {
      vi.useRealTimers()
    })
    const wrapper = await mountSuspended(EditorLimitNotice, {
      props: { places: [place], blocked: false, namedInRefusal: [] },
    })
    expect(wrapper.text()).not.toContain(en['editor.limit.cleared'])
    await wrapper.setProps({ places: [] })
    expect(wrapper.text()).toContain(en['editor.limit.cleared'])
    await vi.advanceTimersByTimeAsync(5999)
    expect(wrapper.text()).toContain(en['editor.limit.cleared'])
    await vi.advanceTimersByTimeAsync(1)
    expect(wrapper.text()).not.toContain(en['editor.limit.cleared'])
    wrapper.unmount()
  })

  it('leads to a place by a link, as the notice of a refused save does', async () => {
    const wrapper = await mountSuspended(EditorLimitNotice, {
      props: { places: [place], blocked: false, namedInRefusal: [] },
    })
    const link = wrapper.get('.editor__limits-places a.ui-place-link')
    expect(link.text()).toBe('Title')
    await link.trigger('click')
    expect(wrapper.emitted('jump')).toEqual([[place]])
    wrapper.unmount()
  })

  const mounted = async (places: LimitPlace[], blocked = false, namedInRefusal: string[] = []) => {
    const wrapper = await mountSuspended(EditorLimitNotice, { props: { places, blocked, namedInRefusal } })
    const said = { lead: wrapper.get('.editor__limits-lead').text(), fix: wrapper.get('.fix-line').text() }
    wrapper.unmount()
    return said
  }
  const picture: LimitPlace = {
    ...place,
    key: '/panels/1/picture/type',
    way: ['panels', '1', 'picture'],
    place: '/panels/1/picture',
    where: 'Panels › Row 2 › Picture',
    message: `Wrong type\nFix: ${OTHER_FILE}`,
    kind: 'type',
    field: 'panels',
    fieldLabel: 'Panels',
    pointer: '/panels/1/picture',
  }

  it('names the list whose changes wait for a place in it, once, no field for a place of its own, and the way out below', async () => {
    const two = await mounted([
      picture,
      { ...picture, key: '/panels/2/picture/type', place: '/panels/2/picture', pointer: '/panels/2/picture' },
    ])
    expect(two.lead).toBe(interpolate(en['editor.limit.saveableInside_other'], { count: 2, where: 'in “Panels”' }))
    expect(two.fix).toContain(OTHER_FILE)
    const mixed = await mounted([picture, place])
    expect(mixed.lead).toBe(interpolate(en['editor.limit.saveableMixed_other'], { count: 2, where: 'in “Panels”' }))
    expect(mixed.fix).toContain(en['editor.limit.fix.mixed'])
    const own = await mounted([
      place,
      {
        ...place,
        key: '/intro',
        place: '/intro',
        pointer: '/intro',
        way: ['intro'],
        field: 'intro',
        fieldLabel: 'Intro',
      },
    ])
    expect(own.lead).toBe(interpolate(en['editor.limit.saveable_other'], { count: 2 }))
    const block = await mounted([{ ...place, field: 'body', fieldLabel: 'Blocks', inBlocks: true, blockId: 'b1' }])
    expect(block.lead).toBe(
      '1 place breaks the rules of its field. Changes to the blocks can be saved only after it is corrected:',
    )
    const both = await mounted([
      picture,
      { ...place, field: 'body', fieldLabel: 'Blocks', inBlocks: true, blockId: 'b1' },
    ])
    expect(both.lead).toBe(
      '2 places break the rules of their fields. Changes in “Panels” and to the blocks can be saved only after they are corrected:',
    )
  })

  it('lists one place per line', async () => {
    const wrapper = await mountSuspended(EditorLimitNotice, {
      props: { places: [place, { ...place, key: '/intro', where: 'Intro' }], blocked: false, namedInRefusal: [] },
    })
    expect(wrapper.get('.ui-place-list').classes()).not.toContain('ui-place-list--names')
    wrapper.unmount()
  })

  it('gives the way out the field names, once where all places share it', async () => {
    const long: LimitPlace = {
      ...place,
      key: 'intro',
      where: 'Intro',
      message: `Too long\nFix: ${SHORTER}`,
      kind: 'length',
      field: 'intro',
      fieldLabel: 'Intro',
      pointer: '/intro',
    }
    expect((await mounted([long])).fix).toBe(`Fix: ${SHORTER}`)
    expect((await mounted([long, { ...long, key: 'note', pointer: '/note' }])).fix).toBe(`Fix: ${SHORTER}`)
    expect((await mounted([place, long])).fix).toContain(en['editor.limit.fix.bound'])
    expect((await mounted([place, long, picture])).fix).toContain(en['editor.limit.fix.bound'])
    expect((await mounted([place, { ...place, key: 'files', message: 'Too many\nFix: Remove files.' }])).fix).toContain(
      en['editor.limit.fix.limit'],
    )
  })

  it('leaves the way out of another bound to its field', async () => {
    const low: LimitPlace = {
      ...place,
      key: 'count',
      where: 'Count',
      message: 'Too low',
      kind: 'bound',
      field: 'count',
      fieldLabel: 'Count',
      pointer: '/count',
    }
    expect((await mounted([low])).fix).toContain(en['editor.limit.fix.bound'])
    expect((await mounted([low, picture])).fix).toContain(en['editor.limit.fix.bound'])
  })

  it('says why a change waits and how to go on, and which field to change for a hidden one', async () => {
    const said = await mounted([place, { ...picture, blocking: true, hiddenBy: ['Kind'] }], true)
    expect(said.lead).toBe(interpolate(en['editor.limit.blocked_one'], { count: 1 }))
    expect(said.fix).toContain(`${OTHER_FILE} ${interpolate(en['editor.places.fix.hidden'], { fields: '“Kind”' })}`)
    expect((await mounted([place])).fix).toContain('Delete rows.')
  })
  it('leaves out a place the refusal below names already, and itself with the last one', async () => {
    const refused = { ...picture, blocking: true }
    const said = await mounted([place, refused], true, [refused.place])
    expect(said.lead).toBe(interpolate(en['editor.limit.saveable_one'], { count: 1 }))
    expect(said.fix).toContain('Delete rows.')
    const wrapper = await mountSuspended(EditorLimitNotice, {
      props: { places: [refused], blocked: true, namedInRefusal: [refused.place] },
    })
    expect(wrapper.find('.editor__limits-alert').exists()).toBe(false)
    expect(wrapper.text()).not.toContain(en['editor.limit.cleared'])
    wrapper.unmount()
  })
})
