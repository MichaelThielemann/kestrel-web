import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it } from 'vitest'
import type { MediaItem } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import { interpolate } from '#kestrel-admin/composables/useT'
import { holdSystemManager } from '../utils/reason-text'
import { serveSchema } from '../utils/__fixtures__/serve-schema'
import MediaDetail from './MediaDetail.vue'
import UiDisabledHint from './ui/DisabledHint.vue'

function file(over: Partial<MediaItem> = {}): MediaItem {
  return {
    id: 'f1',
    filename: 'f1.png',
    folder: '',
    contentType: 'image/png',
    size: 1024,
    path: '/media/f1/f1.png',
    available: true,
    createdAt: 1,
    updatedAt: 1,
    provenance: { origin: 'human' },
    textOrigin: { alt: null, description: null, title: null },
    width: 10,
    height: 10,
    alt: 'A boat',
    title: null,
    description: null,
    variantCounts: { done: 0, pending: 0, error: 0, failed: 0 },
    focus: null,
    framing: { focus: null, crops: {}, width: null, height: null, ratios: [] },
    variants: [],
    ...over,
  }
}

const mark = { kind: 'ai' as const, tool: 'Test tool', model: 'test-1' }
const mountDetail = (item: MediaItem, alt = item.alt ?? '') =>
  mountSuspended(MediaDetail, {
    props: { file: item, draft: { filename: item.filename, alt }, dirty: false, canSave: true, canDelete: false },
  })
const badges = (wrapper: Awaited<ReturnType<typeof mountDetail>>) => wrapper.findAll('[data-origin]')

describe('MediaDetail text origin mark', () => {
  it('marks a stored ai text and turns the mark into the edited one once the text changes', async () => {
    const item = file({ textOrigin: { alt: mark, title: null, description: null } })
    const unchanged = await mountDetail(item)
    expect(badges(unchanged).map((b) => [b.attributes('data-origin'), b.text()])).toEqual([
      ['ai', en['mediaSuggest.origin.ai']],
    ])
    unchanged.unmount()

    const edited = await mountDetail(item, 'A boat at sunrise')
    expect(badges(edited).map((b) => [b.attributes('data-origin'), b.text()])).toEqual([
      ['mixed', en['mediaSuggest.origin.mixed']],
    ])
    edited.unmount()
  })

  it('shows no mark for a text without an origin or an item without textOrigin', async () => {
    const plain = await mountDetail(file())
    expect(badges(plain)).toHaveLength(0)
    plain.unmount()
    const withoutOrigin = file()
    Reflect.deleteProperty(withoutOrigin, 'textOrigin')
    const old = await mountDetail(withoutOrigin)
    expect(badges(old)).toHaveLength(0)
    old.unmount()
  })
})

describe('MediaDetail alternative text length', () => {
  it('names a text above the longest length at the field and does not save it', async () => {
    const wrapper = await mountDetail(file(), 'x'.repeat(2001))
    await wrapper.setProps({ dirty: true })
    const save = () => wrapper.get('[data-test="media-detail-save"]')
    const reason = (): unknown => wrapper.getComponent(UiDisabledHint).props('reason')
    expect(wrapper.get('textarea').element.value).toHaveLength(2001)
    expect(wrapper.get('.ui-field__warning .ui-message-lines__message').text()).toBe(
      interpolate(en['validation.overLength'], { n: '2,001', max: '2,000' }),
    )
    expect(wrapper.get('.ui-field__counter--warning').text()).toBe('2,001 / 2,000')
    expect(save().attributes('disabled')).toBeDefined()
    expect(reason()).toBe(en['input.textTooLong'])
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('save')).toBeUndefined()

    await wrapper.setProps({ draft: { filename: 'f1.png', alt: '👍'.repeat(2000) } })
    expect(wrapper.find('.ui-field__warning').exists()).toBe(false)
    expect(wrapper.findAll('.ui-field__counter').map((c) => c.text())).toContain('2,000 / 2,000')
    expect(save().attributes('disabled')).toBeUndefined()
    expect(reason()).toBeUndefined()
    await wrapper.setProps({ dirty: false })
    expect(reason()).toBe(en['editor.noChangesToSave'])
    wrapper.unmount()
  })
})

describe('MediaDetail lock of the save', () => {
  it('counts the text as it is sent, and takes no stored text for one that is sent', async () => {
    const stored = 'x'.repeat(2002)
    const wrapper = await mountDetail({ ...file(), alt: stored })
    await wrapper.setProps({ dirty: true, draft: { filename: 'renamed.png', alt: stored } })
    const save = () => wrapper.get('[data-test="media-detail-save"]')
    expect(wrapper.get('.ui-field__counter--warning').text()).toBe('2,002 / 2,000')
    expect(save().attributes('disabled')).toBeUndefined()
    await wrapper.setProps({ draft: { filename: 'renamed.png', alt: `${'x'.repeat(2000)}\n` } })
    expect(wrapper.get('.ui-field__counter--warning').text()).toBe('2,001 / 2,000')
    expect(save().attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })
})

describe('MediaDetail actions', () => {
  it('offers moving the file while it is the one selected and still there', async () => {
    const wrapper = await mountDetail(file())
    const move = () => wrapper.find('[data-test="media-detail-move"]')
    expect(move().exists()).toBe(false)
    await wrapper.setProps({ canMove: true })
    expect(move().attributes('aria-label')).toBe(en['media.selection.move'])
    await move().trigger('click')
    expect(wrapper.emitted('move')).toHaveLength(1)
    await wrapper.setProps({ diverged: true })
    expect(move().exists()).toBe(false)
    await wrapper.setProps({ diverged: false, gone: true })
    expect(move().exists()).toBe(false)
    wrapper.unmount()
  })
})

describe('MediaDetail for an account that does not see every field', () => {
  it('keeps the name as it is, leaves out the alternative text and the upload date, and the save button only without name and text', async () => {
    const shown = async (...mediaFields: string[]) => {
      await serveSchema({ mediaFields })
      const wrapper = await mountDetail(file())
      const found = {
        name: wrapper.get('input').attributes('readonly') === undefined,
        alt: wrapper.find('textarea').exists(),
        save: wrapper.find('[data-test="media-detail-save"]').exists(),
        uploaded: wrapper.findAll('dt').some((term) => term.text() === en['media.colUploaded']),
      }
      wrapper.unmount()
      return found
    }

    expect(await shown('id', 'filename')).toEqual({ name: true, alt: false, save: true, uploaded: false })
    expect(await shown('id', 'alt', 'createdAt')).toEqual({ name: false, alt: true, save: true, uploaded: true })
    expect(await shown('id', 'folder')).toEqual({ name: false, alt: false, save: false, uploaded: false })
  })
})

describe('MediaDetail alternative text key', () => {
  const press = (wrapper: Awaited<ReturnType<typeof mountDetail>>, init: KeyboardEventInit = {}) =>
    wrapper
      .get('textarea')
      .element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...init }))

  it('saves with Enter, not with Shift+Enter nor while composing', async () => {
    const wrapper = await mountDetail(file(), 'Another boat')
    await wrapper.setProps({ dirty: true })
    expect(press(wrapper, { shiftKey: true })).toBe(true)
    expect(press(wrapper, { isComposing: true })).toBe(true)
    expect(wrapper.emitted('save')).toBeUndefined()
    expect(press(wrapper)).toBe(false)
    expect(wrapper.emitted('save')).toHaveLength(1)
    wrapper.unmount()
  })

  it('does not save with Enter while the field is read-only', async () => {
    const wrapper = await mountDetail(file(), 'Another boat')
    await wrapper.setProps({ dirty: true, canSave: false })
    press(wrapper)
    expect(wrapper.emitted('save')).toBeUndefined()
    wrapper.unmount()
  })
})

describe('MediaDetail facts', () => {
  it('draws the facts of the file with the fact list of the kit, values at the end', async () => {
    const wrapper = await mountDetail(file())
    const list = wrapper.get('dl.ui-fact-list')
    expect(list.attributes('data-values')).toBe('end')
    expect(list.findAll('dt').map((term) => term.text())).toEqual([
      en['media.colType'],
      en['media.colSize'],
      en['media.colDimensions'],
      en['media.colUploaded'],
    ])
    wrapper.unmount()
  })
})

describe('MediaDetail messages', () => {
  it('asks to save or discard first until a save failed, then only says why', async () => {
    const item = file()
    const wrapper = await mountSuspended(MediaDetail, {
      props: {
        file: item,
        draft: { filename: item.filename, alt: 'A boat at night' },
        dirty: true,
        diverged: true,
        canSave: true,
        canDelete: true,
      },
    })
    expect(wrapper.find('[data-test="media-detail-unsaved"]').exists()).toBe(true)
    await wrapper.setProps({ error: { message: en['mediaConflict.gone'], fix: en['mediaConflict.goneFix'] } })
    expect(wrapper.find('[data-test="media-detail-unsaved"]').exists()).toBe(false)
    expect(wrapper.text()).toContain(en['mediaConflict.gone'])
    wrapper.unmount()
  })
})

describe('MediaDetail of a file that is gone', () => {
  it('keeps the input readable and copyable, offers nothing that needs the file, and leaves the way out', async () => {
    const item = file()
    const error = { message: en['mediaConflict.gone'], fix: en['mediaConflict.goneFix'] }
    const wrapper = await mountSuspended(MediaDetail, {
      props: {
        file: item,
        draft: { filename: item.filename, alt: 'A boat at night' },
        dirty: true,
        diverged: true,
        gone: true,
        error,
        errorTone: 'warning',
        canSave: true,
        canDelete: true,
      },
    })
    const fields = [wrapper.get('input'), wrapper.get('textarea')]
    expect(
      fields.map((field) => [field.attributes('readonly') !== undefined, field.attributes('disabled') !== undefined]),
    ).toEqual([
      [true, false],
      [true, false],
    ])
    expect(wrapper.get('textarea').element.value).toBe('A boat at night')
    expect(wrapper.find('[data-test="media-detail-save"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="media-detail-all"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="media-detail-download"]').exists()).toBe(false)
    expect(wrapper.get('[data-test="media-detail-delete"]').attributes('disabled')).toBeDefined()
    expect(wrapper.find('[data-test="media-detail-unsaved"]').exists()).toBe(false)
    const alert = wrapper.get('.media-detail__form .ui-alert')
    expect(alert.classes()).toContain('ui-alert--warning')
    expect(alert.text()).toContain(en['mediaConflict.gone'])
    expect(wrapper.findAll('[data-unsaved]').map((field) => field.element.tagName)).toEqual(['TEXTAREA'])
    await wrapper.setProps({ draft: { filename: 'boat-at-night.png', alt: item.alt ?? '' } })
    expect(wrapper.findAll('[data-unsaved]').map((field) => field.element.tagName)).toEqual(['INPUT'])

    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('save')).toBeUndefined()
    await wrapper.get('[data-test="media-detail-discard"]').trigger('click')
    expect(wrapper.emitted('discard')).toHaveLength(1)
    wrapper.unmount()
  })
})

describe('MediaDetail for an account that may not read when the file was saved', () => {
  afterEach(() => {
    holdSystemManager(false)
  })
  const unversioned = () => serveSchema({ mediaFields: ['id', 'filename', 'folder', 'alt'] })

  it('locks the alternative text beforehand and says why at the field, and leaves the name open', async () => {
    await unversioned()
    const wrapper = await mountDetail(file())
    const alt = wrapper.get('textarea')
    expect(alt.attributes('readonly')).toBeDefined()
    expect(wrapper.get('input').attributes('readonly')).toBeUndefined()
    const reason = wrapper.get(`[id="${alt.attributes('aria-describedby') ?? ''}"]`)
    expect(reason.text()).toContain(en['mediaConflict.versionUnknown'])
    expect(reason.text()).toContain(en['mediaConflict.versionUnknownFix'])
    expect(wrapper.text()).not.toContain('updatedAt')
    wrapper.unmount()
  })

  it('names the key of the field to who manages the system', async () => {
    await unversioned()
    holdSystemManager(true)
    const wrapper = await mountDetail(file())
    expect(wrapper.text()).toContain(en['mediaConflict.versionUnknownFixManager'])
    wrapper.unmount()
  })

  it('locks nothing for an account that may read it, and says nothing to one that may not edit at all', async () => {
    const cut = file()
    Reflect.deleteProperty(cut, 'updatedAt')
    const free = await mountDetail(cut)
    expect(free.get('textarea').attributes('readonly')).toBeUndefined()
    expect(free.text()).not.toContain(en['mediaConflict.versionUnknown'])
    free.unmount()
    await unversioned()
    const item = file()
    const viewing = await mountSuspended(MediaDetail, {
      props: {
        file: item,
        draft: { filename: item.filename, alt: 'A boat' },
        dirty: false,
        canSave: false,
        canDelete: false,
      },
    })
    expect(viewing.text()).not.toContain(en['mediaConflict.versionUnknown'])
    viewing.unmount()
  })
})
