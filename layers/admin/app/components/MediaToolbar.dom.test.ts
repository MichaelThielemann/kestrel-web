import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { MediaAccept } from '#kestrel-core/app/utils/media-accept'
import MediaToolbar from './MediaToolbar.vue'

async function fileAccept(accept: MediaAccept | undefined) {
  const wrapper = await mountSuspended(MediaToolbar, { props: { view: 'grid', search: '', canUpload: true, canCreateFolder: false, accept } })
  onTestFinished(() => wrapper.unmount())
  return wrapper.get('input[type="file"]').attributes('accept')
}

describe('MediaToolbar file dialog types', () => {
  it('offers the accepted media types and wildcards, joined with commas', async () => {
    expect(await fileAccept(['image/png', 'video/mp4'])).toBe('image/png,video/mp4')
    expect(await fileAccept(['Video/*'])).toBe('video/*')
  })

  it('offers images for the image shorthand', async () => {
    expect(await fileAccept('image')).toBe('image/*')
  })

  it('offers every file for any, no value and a single string other than the shorthands', async () => {
    expect(await fileAccept('any')).toBeUndefined()
    expect(await fileAccept(undefined)).toBeUndefined()
    expect(await fileAccept(boundaryCast<MediaAccept>('video', 'json'))).toBeUndefined()
  })
})

describe('MediaToolbar actions', () => {
  it('draws the upload and new-folder buttons with their icon through the button, not beside it', async () => {
    const wrapper = await mountSuspended(MediaToolbar, { props: { view: 'grid', search: '', canUpload: true, canCreateFolder: true } })
    onTestFinished(() => wrapper.unmount())

    const buttons = wrapper.findAll('.ui-button')
    expect(buttons.map((b) => b.get('.ui-button__icon').attributes('data-icon'))).toEqual(['upload', 'folder-plus'])
  })
})

describe('MediaToolbar filter row', () => {
  it('lines up the type segment, the search with its magnifier, the sort and the view switch in one row', async () => {
    const wrapper = await mountSuspended(MediaToolbar, { props: { view: 'grid', search: '', canUpload: false, canCreateFolder: false, sort: '-createdAt', resultCount: 3 } })
    onTestFinished(() => wrapper.unmount())

    const row = wrapper.get('.media-toolbar__row')
    const order = row.findAll('.media-toolbar__filter, .media-toolbar__search, .media-toolbar__sort, .media-toolbar__actions > .ui-btngroup').map((el) => el.classes()[0])
    expect(order).toEqual(['media-toolbar__filter', 'media-toolbar__search', 'media-toolbar__sort', 'ui-btngroup'])
    expect(row.find('.media-toolbar__search').find('[data-icon="search"]').exists()).toBe(true)
    expect(wrapper.get('[data-test="media-count"]').text()).toBe('3 files')
    expect(row.find('[data-test="media-count"]').exists()).toBe(false)
  })
})
