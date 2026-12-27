import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished } from 'vitest'
import { nextTick } from 'vue'
import { en } from '#kestrel-admin/i18n/en'
import MediaNewFolderDialog from './MediaNewFolderDialog.vue'

function dialog(): Element {
  const content = document.body.querySelector('.ui-dialog__content')
  if (!content) throw new Error('expected the folder dialog to render')
  return content
}

async function typeName(value: string) {
  const wrapper = await mountSuspended(MediaNewFolderDialog, { props: { open: true }, attachTo: document.body })
  onTestFinished(() => wrapper.unmount())
  await nextTick()
  const input = dialog().querySelector('input')
  if (!input) throw new Error('expected the name input')
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
  await nextTick()
  return { wrapper, input }
}

const refusal = () => dialog().querySelector('.ui-field__error')?.textContent ?? null
const notAllowed = (characters: string) => en['media.folderName.refused'].replace('{characters}', characters)

function suggestion(): HTMLButtonElement | null {
  return dialog().querySelector('[data-test="folder-suggestion"]')
}

describe('MediaNewFolderDialog', () => {
  it('names the ASCII limit and offers the transliterated name, which fills the input', async () => {
    await typeName('Bürger')
    expect(refusal()).toContain(notAllowed('“ü”'))
    expect(refusal()).toContain(en['media.folderName.refused.fix'])
    const button = suggestion()
    expect(button?.textContent).toContain('Use “Buerger”')
    button?.click()
    await nextTick()
    expect(dialog().querySelector('input')?.value).toBe('Buerger')
    expect(document.activeElement).toBe(dialog().querySelector('input'))
    expect(suggestion()).toBeNull()
    expect(refusal()).toBeNull()
  })

  it('names the suggestion in the input description while it is offered', async () => {
    await typeName('Bürger')
    const button = suggestion()
    const described = dialog().querySelector('input')?.getAttribute('aria-describedby') ?? ''
    expect(button?.id).toBeTruthy()
    expect(described.split(' ')).toContain(button?.id)
  })

  it('offers a dash for a space', async () => {
    await typeName('Fotos Sommer')
    expect(suggestion()?.textContent).toContain('Use “Fotos-Sommer”')
  })

  it('offers nothing when no valid name results', async () => {
    await typeName('Bürger!')
    expect(refusal()).toContain(notAllowed('“ü”, “!”'))
    expect(suggestion()).toBeNull()
  })

  it('names the slash of a name for two folders, beside the note that spaces at the edges are gone', async () => {
    const { input } = await typeName(' boats/summer ')
    input.dispatchEvent(new Event('change', { bubbles: true }))
    await nextTick()
    expect(input.value).toBe('boats/summer')
    expect(refusal()).toContain(notAllowed('“/”'))
    expect(dialog().querySelector('.ui-note-line--info')?.textContent).toBe(en['corrections.edgeWhiteSpace'])
  })

  it('takes the click on a refused name back to its field', async () => {
    const { wrapper, input } = await typeName('Bürger')
    const create = dialog().querySelector<HTMLButtonElement>('.ui-dialog__footer .ui-button--primary')!
    create.focus()
    expect(create.disabled).toBe(false)
    create.click()
    await nextTick()
    await nextTick()
    expect(document.activeElement).toBe(input)
    expect(wrapper.emitted('create')).toBeUndefined()
  })

  it('shows a taken name as a warning and any other failure as an error', async () => {
    const wrapper = await mountSuspended(MediaNewFolderDialog, {
      props: { open: true, error: 'taken', tone: 'warning' },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    await nextTick()
    expect(dialog().querySelector('.ui-alert--warning')?.textContent).toContain('taken')
    await wrapper.setProps({ tone: null })
    expect(dialog().querySelector('.ui-alert--error')?.textContent).toContain('taken')
  })

  it('cannot be closed by the title bar or Escape while the folder is being created', async () => {
    const wrapper = await mountSuspended(MediaNewFolderDialog, {
      props: { open: true, busy: true },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    await nextTick()

    expect(dialog().querySelector<HTMLButtonElement>('[data-test="dialog-close"]')?.disabled).toBe(true)
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    dialog().dispatchEvent(escape)
    await nextTick()
    expect(wrapper.emitted('update:open')).toBeUndefined()
  })

  it('can be closed by the title bar again when nothing runs', async () => {
    const wrapper = await mountSuspended(MediaNewFolderDialog, { props: { open: true }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await nextTick()

    expect(dialog().querySelector<HTMLButtonElement>('[data-test="dialog-close"]')?.disabled).toBe(false)
  })
})
