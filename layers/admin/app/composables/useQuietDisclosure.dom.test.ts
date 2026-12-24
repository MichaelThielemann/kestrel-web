import { describe, expect, it } from 'vitest'
import { ref, nextTick } from 'vue'
import { useQuietDisclosure } from './useQuietDisclosure'

const fold = () => {
  const region = document.createElement('div')
  region.innerHTML = '<details open><summary>Server</summary><p>raw</p></details>'
  return { summary: region.querySelector('summary')!, text: region.querySelector('p')! }
}
function clicked(target: Element): Event {
  const event = new Event('click', { bubbles: true })
  target.dispatchEvent(event)
  return event
}

describe('useQuietDisclosure', () => {
  it('stays loud for a click on text inside the opened fold, which nothing would end', () => {
    const { quiet, onUse } = useQuietDisclosure()

    onUse(clicked(fold().text))

    expect(quiet.value).toBe(false)
  })

  it('is quiet while the fold is opened, until what it shows changes', async () => {
    const content = ref('first')
    const { quiet, onUse } = useQuietDisclosure(() => content.value)

    onUse(clicked(fold().summary))
    expect(quiet.value).toBe(true)

    content.value = 'second'
    await nextTick()
    expect(quiet.value).toBe(false)
  })
})
