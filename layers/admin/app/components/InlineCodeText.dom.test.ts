import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import InlineCodeText from './InlineCodeText.vue'

describe('inline code text', () => {
  it('lets a dotted setting name break after its dots and nowhere else by choice', async () => {
    const wrapper = await mountSuspended(InlineCodeText, {
      props: { text: 'Raise `isolation.memoryLimitMb` in `kestrel.config.modules`.' },
    })
    const codes = wrapper.findAll('code')
    expect(codes.map((code) => code.element.innerHTML.replaceAll(/<!--.*?-->|<\/?span[^>]*>/g, ''))).toEqual([
      'isolation.<wbr>memoryLimitMb',
      'kestrel.<wbr>config.<wbr>modules',
    ])
    expect(codes.map((code) => code.text())).toEqual(['isolation.memoryLimitMb', 'kestrel.config.modules'])
  })

  it('keeps a leading dot with the name it starts', async () => {
    const wrapper = await mountSuspended(InlineCodeText, { props: { text: '`.restore-superseded-<time>`' } })
    expect(wrapper.find('wbr').exists()).toBe(false)
    expect(wrapper.text()).toBe('.restore-superseded-<time>')
  })

  it('keeps the hyphens of a command option together', async () => {
    const wrapper = await mountSuspended(InlineCodeText, {
      props: { text: 'Run `kestrel restore --generation 2026` now.' },
    })
    expect(wrapper.findAll('.inline-code-text__option').map((option) => option.text())).toEqual(['--generation'])
    expect(wrapper.get('code').text()).toBe('kestrel restore --generation 2026')
  })

  it('keeps a file name with a hyphen whole where a line has room for it', async () => {
    const wrapper = await mountSuspended(InlineCodeText, {
      props: { text: 'Take it out of `editorOwned` in `shared/collections-ui.ts`.' },
    })
    expect(wrapper.findAll('.inline-code-text__whole').map((word) => word.text())).toEqual(['shared/collections-ui.ts'])
  })

  it('lets an address outside of code break after its slashes, but not after the first one', async () => {
    const text = 'Change the rule so that it does not redirect /events/archive/fair.'
    const wrapper = await mountSuspended(InlineCodeText, { props: { text } })
    expect(wrapper.get('.inline-code-text').element.innerHTML.replaceAll(/<!--.*?-->/g, '')).toBe(
      'Change the rule so that it does not redirect /events/<wbr>archive/<wbr>fair.',
    )
    expect(wrapper.text()).toBe(text)
  })

  it('marks code as no language, so a name is never hyphenated', async () => {
    const wrapper = await mountSuspended(InlineCodeText, { props: { text: 'Raise `memoryLimitMb`.' } })
    expect(wrapper.get('code').attributes('lang')).toBe('zxx')
  })
})
