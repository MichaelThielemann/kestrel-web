import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { en } from '../i18n/en'
import { interpolate } from '../i18n/translate'
import TransferImportConfirm from './TransferImportConfirm.vue'

const choice = {
  conflictMode: 'overwrite' as const,
  includeBroken: false,
  removeHiddenBlocks: false,
  removeUndeclared: false,
}
const props = {
  open: true,
  mode: 'migration' as const,
  choice,
  replaced: 0,
  replacements: [],
  areaOf: (area: string) => area,
  broken: 0,
  hiddenBlocks: 0,
  undeclared: {
    entries: 2,
    parts: 5,
    unhidden: 1,
    inFile: { skip: { entries: 3, parts: 4, unhidden: 0 }, overwrite: { entries: 6, parts: 7, unhidden: 0 } },
  },
  revisions: true,
  busy: false,
  error: null,
}

async function said(over: { conflictMode?: 'skip'; removeUndeclared?: boolean }) {
  const wrapper = await mountSuspended(TransferImportConfirm, {
    props: { ...props, choice: { ...choice, ...over } },
    attachTo: document.body,
  })
  const text = document.body.textContent ?? ''
  wrapper.unmount()
  document.body.innerHTML = ''
  return text
}

describe('the question before an import that meets content the site no longer declares', () => {
  it('says that such entries stay as they are', async () => {
    expect(await said({})).toContain(interpolate(en['transfer.confirm.undeclaredSkipped_other'], { n: 2 }))
  })

  it('says how much is deleted and how many hidden blocks show then', async () => {
    const text = await said({ removeUndeclared: true })
    expect(text).toContain(interpolate(en['transfer.confirm.undeclaredRemoved_other'], { n: 2 }))
    expect(text).toContain(interpolate(en['transfer.confirm.undeclaredParts_other'], { n: 5 }))
    expect(text).toContain(en['transfer.confirm.undeclaredUnhidden_one'])
  })

  it('asks in an import that writes over nothing about the entries of the file alone', async () => {
    const skipped = await said({ conflictMode: 'skip' })
    expect(skipped).toContain(interpolate(en['transfer.confirm.undeclaredInFileSkipped_other'], { n: 3 }))
    expect(skipped).not.toContain(interpolate(en['transfer.confirm.undeclaredSkipped_other'], { n: 2 }))
    const left = await said({ conflictMode: 'skip', removeUndeclared: true })
    expect(left).toContain(interpolate(en['transfer.confirm.undeclaredInFileRemoved_other'], { n: 3 }))
    expect(left).toContain(interpolate(en['transfer.confirm.undeclaredLeftOut_other'], { n: 4 }))
  })

  it('counts both in an import that writes over entries', async () => {
    const text = await said({ removeUndeclared: true })
    expect(text).toContain(interpolate(en['transfer.confirm.undeclaredInFileRemoved_other'], { n: 6 }))
    expect(text).toContain(interpolate(en['transfer.confirm.undeclaredRemoved_other'], { n: 2 }))
  })
})
