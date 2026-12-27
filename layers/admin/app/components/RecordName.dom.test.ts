import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished } from 'vitest'
import RecordName from './RecordName.vue'

const parts = (html: string) =>
  html
    .replaceAll(/<!--.*?-->/g, '')
    .replace(/^<span[^>]*>|<\/span>$/g, '')
    .split('<wbr>')
    .filter(Boolean)

describe('RecordName', () => {
  it('offers a line break in the name of a file after a separator only', async () => {
    const wrapper = await mountSuspended(RecordName, {
      props: { name: 'Luftbild_Sued_2024-02-11_alt.png', file: true },
    })
    onTestFinished(() => wrapper.unmount())
    expect(wrapper.text()).toBe('Luftbild_Sued_2024-02-11_alt.png')
    expect(parts(wrapper.html())).toEqual(['Luftbild_', 'Sued_', '2024-', '02-', '11_', 'alt.png'])
    expect(wrapper.classes()).toContain('record-name--file')
  })

  it('leaves the name of an entry whole', async () => {
    const wrapper = await mountSuspended(RecordName, { props: { name: 'Anna-Lena Berg', to: '/admin/team/1' } })
    onTestFinished(() => wrapper.unmount())
    expect(wrapper.find('wbr').exists()).toBe(false)
    expect(wrapper.find('a').exists()).toBe(true)
  })
})
