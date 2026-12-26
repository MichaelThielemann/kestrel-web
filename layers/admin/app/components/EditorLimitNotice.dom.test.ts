import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import { interpolate } from '#kestrel-admin/composables/useT'
import type { LimitPlace } from '../composables/useEditFormValidation'
import EditorLimitNotice from './EditorLimitNotice.vue'

const place: LimitPlace = { key: '/title', place: '/title', where: 'Title', message: 'Too long', kind: 'limit', blocking: false, field: 'title', fieldLabel: 'Title', pointer: '/title', hiddenBy: [] }

describe('EditorLimitNotice', () => {
  it('says that the last limit is cleared as soon as it is, for six seconds', async () => {
    vi.useFakeTimers()
    onTestFinished(() => { vi.useRealTimers() })
    const wrapper = await mountSuspended(EditorLimitNotice, { props: { places: [place], blocked: false, namedInRefusal: [] } })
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
    const wrapper = await mountSuspended(EditorLimitNotice, { props: { places: [place], blocked: false, namedInRefusal: [] } })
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
  const picture: LimitPlace = { ...place, key: '/panels/1/picture/type', place: '/panels/1/picture', where: 'Panels › Row 2 › Picture', kind: 'type', field: 'panels', fieldLabel: 'Panels', pointer: '/panels/1/picture' }

  it('names the fields whose changes wait, once each, and the way out below it', async () => {
    const two = await mounted([picture, { ...picture, key: '/panels/2/picture/type', place: '/panels/2/picture', pointer: '/panels/2/picture' }])
    expect(two.lead).toBe(interpolate(en['editor.limit.saveable_other'], { count: 2, fields: '“Panels”' }))
    expect(two.fix).toContain(en['editor.limit.fix.type_other'])
    const mixed = await mounted([picture, place])
    expect(mixed.lead).toBe(interpolate(en['editor.limit.saveable_other'], { count: 2, fields: '“Panels” and “Title”' }))
    expect(mixed.fix).toContain(en['editor.limit.fix.mixed'])
  })

  it('says why a change waits and how to go on, and which field to change for a hidden one', async () => {
    const said = await mounted([place, { ...picture, blocking: true, hiddenBy: ['Kind'] }], true)
    expect(said.lead).toBe(interpolate(en['editor.limit.blocked_one'], { count: 1 }))
    expect(said.fix).toContain(`${en['editor.limit.fix.type_one']} ${interpolate(en['editor.places.fix.hidden'], { fields: '“Kind”' })}`)
    expect((await mounted([place])).fix).toContain(en['editor.limit.fix.limit_one'])
  })
  it('leaves out a place the refusal below names already, and itself with the last one', async () => {
    const refused = { ...picture, blocking: true }
    const said = await mounted([place, refused], true, [refused.place])
    expect(said.lead).toBe(interpolate(en['editor.limit.saveable_one'], { count: 1, fields: '“Title”' }))
    expect(said.fix).toContain(en['editor.limit.fix.limit_one'])
    const wrapper = await mountSuspended(EditorLimitNotice, { props: { places: [refused], blocked: true, namedInRefusal: [refused.place] } })
    expect(wrapper.find('.editor__limits-alert').exists()).toBe(false)
    expect(wrapper.text()).not.toContain(en['editor.limit.cleared'])
    wrapper.unmount()
  })
})
