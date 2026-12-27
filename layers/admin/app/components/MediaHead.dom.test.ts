import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
import MediaHead from './MediaHead.vue'

async function mountHead(props: Record<string, unknown>) {
  const wrapper = await mountSuspended(MediaHead, {
    props: { title: 'Media', canUpload: true, canCreateFolder: true, ...props },
  })
  onTestFinished(() => wrapper.unmount())
  return wrapper
}

describe('MediaHead', () => {
  it('names the page and offers upload as the primary action, a new folder and the trash beside it', async () => {
    const wrapper = await mountHead({ trashCount: 3, trashTo: '/admin/media?trash=1' })

    expect(wrapper.get('h1').text()).toBe('Media')
    expect(wrapper.get('[data-test="media-upload"]').classes()).toContain('ui-button--primary')
    expect(wrapper.get('[data-test="media-upload"]').text()).toBe(en['mediaToolbar.upload'])
    expect(wrapper.get('[data-test="media-new-folder"]').text()).toBe(en['mediaToolbar.newFolder'])
    expect(wrapper.get('[data-test="media-trash-entry"]').attributes('href')).toBe('/admin/media?trash=1')
    expect(wrapper.get('[data-test="media-trash-entry"]').text()).toBe(en['media.trash.entry'].replace('{n}', '3'))
  })

  it('emits the new folder request and the files picked for upload', async () => {
    const wrapper = await mountHead({})
    await wrapper.get('[data-test="media-new-folder"]').trigger('click')
    const input = wrapper.get<HTMLInputElement>('input[type="file"]')
    const file = new File(['x'], 'a.jpg', { type: 'image/jpeg' })
    Object.defineProperty(input.element, 'files', { value: [file] })
    await input.trigger('change')

    expect(wrapper.emitted('new-folder')).toHaveLength(1)
    expect(wrapper.emitted('upload')?.[0]).toEqual([[file]])
  })

  it('keeps the trash entry at its place, switched off, while the library could not be loaded', async () => {
    const wrapper = await mountHead({ disabled: true, trashCount: null, trashTo: '/admin/media?trash=1' })

    const actions = wrapper.findAll(
      '[data-test="media-trash-entry"], [data-test="media-new-folder"], [data-test="media-upload"]',
    )
    expect(actions.map((action) => action.attributes('data-test'))).toEqual([
      'media-trash-entry',
      'media-new-folder',
      'media-upload',
    ])
    expect(wrapper.get('[data-test="media-trash-entry"]').attributes('aria-disabled')).toBe('true')
    expect(wrapper.get('[data-test="media-trash-entry"]').text()).toBe(en['media.trash.title'])
  })

  it('leaves out what the user may not do', async () => {
    const wrapper = await mountHead({ canUpload: false, canCreateFolder: false })

    expect(wrapper.find('[data-test="media-upload"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="media-new-folder"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="media-trash-entry"]').exists()).toBe(false)
  })
})
