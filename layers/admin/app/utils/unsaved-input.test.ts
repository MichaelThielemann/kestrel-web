import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

const TYPED = /<(?:KestrelUi(?:TextInput|Textarea|PasswordInput|Select|Combobox|Checkbox|Switch|DatePicker|TagInput|RadioGroup)|input|textarea)\b[^>]*?(?:\sv-model|@update:model-value)/s
const REGISTERS = /\b(?:useUnsavedInput|useUnsavedGuard|beforeAccountLeave|useEditForm|useMediaDetail|useMediaCropEditor|useMediaReplace|useTransferImport)\(/

const NOTHING_TO_LOSE: Readonly<Record<string, string>> = {
  'components/BlockAlias.vue': 'the record\'s form holds it and registers',
  'components/BlockPicker.vue': 'a search, filter, selection or view switch',
  'components/CollectionListBar.vue': 'a search, filter, selection or view switch',
  'components/CollectionListPager.vue': 'a search, filter, selection or view switch',
  'components/CollectionListTable.vue': 'a search, filter, selection or view switch',
  'components/CollectionTrashTable.vue': 'a search, filter, selection or view switch',
  'components/InsightsConfig.vue': 'a search, filter, selection or view switch',
  'components/InsightsGraphToolbar.vue': 'a search, filter, selection or view switch',
  'components/InsightsListBar.vue': 'a search, filter, selection or view switch',
  'components/InsightsPipelines.vue': 'a search, filter, selection or view switch',
  'components/LoginEnrollmentCode.vue': 'nobody is signed in on this page yet',
  'components/LoginRecoveryCodes.vue': 'nobody is signed in on this page yet',
  'components/LoginSecondFactor.vue': 'nobody is signed in on this page yet',
  'components/LoginSecondFactorSetup.vue': 'nobody is signed in on this page yet',
  'components/MediaAltField.vue': 'the record\'s form holds it and registers',
  'components/MediaCropRatio.vue': 'the crop editor holds it and registers',
  'components/MediaDeleteDialog.vue': 'it only confirms an action',
  'components/MediaDetail.vue': 'the record\'s form holds it and registers',
  'components/MediaFilterControls.vue': 'a search, filter, selection or view switch',
  'components/MediaItemCheck.vue': 'a search, filter, selection or view switch',
  'components/MediaMoveToDialog.vue': 'it only confirms an action',
  'components/MediaPathBar.vue': 'a search, filter, selection or view switch',
  'components/MediaTable.vue': 'a search, filter, selection or view switch',
  'components/MediaToolField.vue': 'the dialog around it holds it and registers',
  'components/MediaToolbar.vue': 'a search, filter, selection or view switch',
  'components/MediaTrashTable.vue': 'a search, filter, selection or view switch',
  'components/PageFields.vue': 'the record\'s form holds it and registers',
  'components/ReauthDialog.vue': 'it only confirms an action',
  'components/SeoFields.vue': 'the record\'s form holds it and registers',
  'components/TransferImportConfirm.vue': 'it only confirms an action',
  'components/TranslationCopyBanner.vue': 'a search, filter, selection or view switch',
  'components/UserDeleteDialog.vue': 'it only confirms an action',
  'pages/admin/insights/modules/[...name].vue': 'a search, filter, selection or view switch',
}

function vueFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return entry.name === 'ui' || entry.name === 'field' ? [] : vueFiles(path)
    return entry.name.endsWith('.vue') ? [path] : []
  })
}

describe('input that a reload would lose', () => {
  it('is registered by every form that takes it', () => {
    const unregistered = vueFiles(ROOT)
      .filter((path) => {
        const text = readFileSync(path, 'utf8')
        return TYPED.test(text) && !REGISTERS.test(text)
      })
      .map((path) => relative(ROOT, path))
      .sort()

    expect(unregistered).toEqual(Object.keys(NOTHING_TO_LOSE).sort())
  })
})

const ONE_VALUE_AT_MOST: Readonly<Record<string, string>> = {
  'components/MediaNewFolderDialog.vue': 'one short name',
  'components/MediaRenameDialog.vue': 'one short name',
  'components/PageHistoryDetails.vue': 'one short name of a version',
  'components/SystemReplication.vue': 'one moment in time',
  'components/TransferExport.vue': 'choices that are made again in a few clicks',
}

describe('input that leaving the page would lose', () => {
  it('is kept by every form that takes more than one short value', () => {
    const unguarded = vueFiles(ROOT)
      .filter((path) => {
        const text = readFileSync(path, 'utf8')
        return /\buseUnsavedInput\(/.test(text) && !text.includes('guard: true')
      })
      .map((path) => relative(ROOT, path))
      .sort()

    expect(unguarded).toEqual(Object.keys(ONE_VALUE_AT_MOST).sort())
  })
})
