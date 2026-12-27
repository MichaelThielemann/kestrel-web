import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, vi } from 'vitest'
import type { UploadItem } from '../composables/useMediaUpload'
import { en } from '../i18n/en'
import MediaUploadTile from './MediaUploadTile.vue'
import { keyboardFocus } from '../utils/__fixtures__/keyboard-focus'

function item(over: Partial<UploadItem> = {}): UploadItem {
  return {
    id: 'u1',
    file: new File(['x'], 'a.png'),
    filename: 'a.png',
    folder: '',
    status: 'uploading',
    progress: 50,
    ...over,
  }
}

describe('MediaUploadTile', () => {
  it('says what to do in the tooltip of a refused file', async () => {
    const wrapper = await mountSuspended(MediaUploadTile, {
      props: {
        item: item({
          status: 'skipped',
          progress: 0,
          message: { message: 'The name is taken.', fix: 'Rename the file.' },
        }),
      },
      attachTo: document.body,
    })

    await keyboardFocus(wrapper.get('.media-upload-tile__badge'))

    await vi.waitFor(() =>
      expect(document.querySelector('[role="tooltip"]')?.textContent).toContain('Rename the file.'),
    )
    wrapper.unmount()
  })

  it('shows a determinate bar at 0% and "Waiting…" while queued', async () => {
    const wrapper = await mountSuspended(MediaUploadTile, { props: { item: item({ status: 'queued', progress: 0 }) } })

    const bar = wrapper.get('[role="progressbar"]')
    expect(bar.attributes('aria-valuenow')).toBe('0')
    expect(bar.attributes('aria-valuetext')).toBe('Waiting…')
  })

  it('shows an empty bar and says that the server is busy while the file waits for its repeat', async () => {
    const wrapper = await mountSuspended(MediaUploadTile, {
      props: { item: item({ status: 'postponed', progress: 0, retry: { attempt: 1, attempts: 5, waiting: true } }) },
    })

    const bar = wrapper.get('[role="progressbar"]')
    expect(bar.attributes('aria-valuenow')).toBe('0')
    expect(bar.attributes('aria-valuetext')).toBe('Server is busy')
    expect(wrapper.get('.media-upload-tile__repeat').text()).toBe(en['upload.busy.tile'])

    await wrapper.setProps({
      item: item({ status: 'uploading', progress: 0, retry: { attempt: 1, attempts: 5, waiting: false } }),
    })
    expect(wrapper.get('.media-upload-tile__repeat').text()).toBe(en['upload.busy.tile'])
    await wrapper.setProps({ item: item({ status: 'uploading', progress: 0 }) })
    expect(wrapper.find('.media-upload-tile__repeat').exists()).toBe(false)
  })

  it('shows an indeterminate bar with "Processing…" while the response is outstanding', async () => {
    const wrapper = await mountSuspended(MediaUploadTile, {
      props: { item: item({ status: 'processing', progress: 100 }) },
    })

    const bar = wrapper.get('[role="progressbar"]')
    expect(bar.attributes('aria-valuenow')).toBeUndefined()
    expect(bar.attributes('aria-valuetext')).toBe('Processing…')
  })

  it('shows "Processing…" over a finished upload that is not available yet, in place of the variants chip', async () => {
    const wrapper = await mountSuspended(MediaUploadTile, {
      props: {
        item: item({ status: 'done', progress: 100 }),
        processing: true,
        chipState: 'pending',
        chipDone: 1,
        chipTotal: 3,
      },
    })

    expect(wrapper.get('.media-upload-tile__processing').text()).toBe('Processing…')
    expect(wrapper.find('.media-variant-chip').exists()).toBe(false)
  })

  it('shows the variants chip on a finished upload once it is no longer processing', async () => {
    const wrapper = await mountSuspended(MediaUploadTile, {
      props: {
        item: item({ status: 'done', progress: 100 }),
        processing: false,
        chipState: 'pending',
        chipDone: 1,
        chipTotal: 3,
      },
    })

    expect(wrapper.find('.media-upload-tile__processing').exists()).toBe(false)
    expect(wrapper.get('.media-variant-chip').text()).toContain('1/3')
  })

  it('names the file on the failed tile, not only in the dismiss button label', async () => {
    const wrapper = await mountSuspended(MediaUploadTile, {
      props: { item: item({ status: 'failed', message: 'boom' }) },
    })

    expect(wrapper.get('.media-upload-tile__failed').text()).toContain('a.png')
    expect(wrapper.get('.media-upload-tile__failed').text()).toContain('boom')
  })

  it.each(['skipped', 'failed', 'uploading'] as const)(
    'cuts a long name in its middle and has the whole one in a tooltip (%s)',
    async (status) => {
      const filename = `${'a'.repeat(100)}-${'z'.repeat(100)}.png`
      const wrapper = await mountSuspended(MediaUploadTile, {
        props: { item: item({ status, filename, message: 'boom' }) },
        attachTo: document.body,
      })
      const name = wrapper.get('.media-upload-name')
      expect(name.text()).toBe(`${'a'.repeat(24)}…${'z'.repeat(19)}.png`)
      expect(name.attributes('tabindex')).toBe('0')
      await keyboardFocus(name)
      await vi.waitFor(() => expect(document.querySelector('[role="tooltip"]')?.textContent).toContain(filename))
      wrapper.unmount()
    },
  )

  it('shows an indeterminate bar while the transport cannot compute a total', async () => {
    const wrapper = await mountSuspended(MediaUploadTile, {
      props: { item: item({ status: 'uploading', progress: 0, totalKnown: false }) },
    })

    const bar = wrapper.get('[role="progressbar"]')
    expect(bar.attributes('aria-valuenow')).toBeUndefined()
  })

  it('shows a determinate 0% while the total is known and no bytes are sent yet', async () => {
    const wrapper = await mountSuspended(MediaUploadTile, {
      props: { item: item({ status: 'uploading', progress: 0, totalKnown: true }) },
    })

    const bar = wrapper.get('[role="progressbar"]')
    expect(bar.attributes('aria-valuenow')).toBe('0')
  })

  it('shows a file icon, not the literal "no preview" text, when there is no local preview', async () => {
    const wrapper = await mountSuspended(MediaUploadTile, { props: { item: item({ status: 'uploading' }) } })

    expect(wrapper.text()).not.toContain('No preview')
    expect(wrapper.find('.media-upload-tile__badge svg').exists()).toBe(true)
  })

  it('shows a neutral image icon, not the generic file icon, for an image upload with no local preview yet', async () => {
    const wrapper = await mountSuspended(MediaUploadTile, {
      props: { item: item({ status: 'uploading', file: new File(['x'], 'a.png', { type: 'image/png' }) }) },
    })

    expect(wrapper.get('.media-upload-tile__badge').html()).toContain('circle')
  })

  it('has no dangling aria-describedby on the thumbnail wrapper', async () => {
    const wrapper = await mountSuspended(MediaUploadTile, { props: { item: item({ status: 'uploading' }) } })

    expect(wrapper.find('[aria-describedby]').exists()).toBe(false)
  })

  it('offers retry on a failed tile that can succeed again, and emits the item id', async () => {
    const wrapper = await mountSuspended(MediaUploadTile, {
      props: { item: item({ status: 'failed', code: 'NETWORK', message: 'No connection' }), retryable: true },
    })

    await wrapper.get('[aria-label="Retry a.png"]').trigger('click')

    expect(wrapper.emitted('retry')).toEqual([['u1']])
  })

  it('shows a tile skipped for its size muted, with its reason and without a retry', async () => {
    const wrapper = await mountSuspended(MediaUploadTile, {
      props: { item: item({ status: 'skipped', code: 'TOO_LARGE', message: 'Too large' }), retryable: false },
    })

    expect(wrapper.get('.media-upload-tile__failed').classes()).toContain('media-upload-tile__failed--muted')
    expect(wrapper.get('.media-upload-tile__failed').text()).toContain('Too large')

    expect(wrapper.find('[aria-label="Retry a.png"]').exists()).toBe(false)
    expect(wrapper.find('[aria-label="Dismiss a.png"]').exists()).toBe(true)
  })

  it('offers the full refusal of a skipped tile as a tooltip on a tab stop, also where the tile shows a short one', async () => {
    const short = await mountSuspended(MediaUploadTile, {
      props: {
        item: item({
          status: 'skipped',
          code: 'TOO_LARGE',
          message: 'The image is larger than the allowed 20 MB',
          shortMessage: 'Over 20 MB',
        }),
        retryable: false,
      },
      attachTo: document.body,
    })
    const badge = short.get('.media-upload-tile__badge--text')
    expect(badge.text()).toContain('Over 20 MB')
    expect(badge.attributes('tabindex')).toBe('0')
    expect(badge.attributes('title')).toBeUndefined()
    await keyboardFocus(badge)
    await vi.waitFor(() =>
      expect(document.body.querySelector('.ui-tooltip')?.textContent).toContain(
        'The image is larger than the allowed 20 MB',
      ),
    )
    short.unmount()

    const long = 'The server refused the file because it does not accept files of this kind in this folder'
    const plain = await mountSuspended(MediaUploadTile, {
      props: { item: item({ status: 'skipped', code: 'REFUSED', message: long }), retryable: false },
      attachTo: document.body,
    })
    const plainBadge = plain.get('.media-upload-tile__badge--text')
    expect(plainBadge.attributes('tabindex')).toBe('0')
    await keyboardFocus(plainBadge)
    await vi.waitFor(() => expect(document.body.querySelector('.ui-tooltip')?.textContent).toContain(long))
    plain.unmount()

    const bare = await mountSuspended(MediaUploadTile, {
      props: { item: item({ status: 'skipped', code: 'TOO_LARGE' }), retryable: false },
    })
    expect(bare.get('.media-upload-tile__badge--text').attributes('tabindex')).toBeUndefined()
    bare.unmount()
  })

  it('shows a cancelled tile with its state text and a retry', async () => {
    const wrapper = await mountSuspended(MediaUploadTile, {
      props: { item: item({ status: 'cancelled', message: 'Cancelled' }), retryable: true },
    })

    expect(wrapper.get('.media-upload-tile__failed').text()).toContain('Cancelled')
    expect(wrapper.find('[aria-label="Retry a.png"]').exists()).toBe(true)
    expect(wrapper.find('[aria-label="Dismiss a.png"]').exists()).toBe(true)
  })

  it('names the state in text below the bar while the file waits', async () => {
    const wrapper = await mountSuspended(MediaUploadTile, { props: { item: item({ status: 'queued', progress: 0 }) } })

    expect(wrapper.get('.media-upload-tile__status').text()).toBe('Waiting…')
  })

  it('offers to copy the error id of a failed upload', async () => {
    const failed = await mountSuspended(MediaUploadTile, {
      props: { item: item({ status: 'failed', message: 'Refused', requestId: 'f0e1d2c3b4a5' }) },
    })
    const withoutId = await mountSuspended(MediaUploadTile, {
      props: { item: item({ status: 'failed', message: 'Refused' }) },
    })

    expect(failed.find('[aria-label="Copy error ID f0e1d2c3b4a5"]').exists()).toBe(true)
    expect(withoutId.find('[aria-label^="Copy error ID"]').exists()).toBe(false)
  })
})
