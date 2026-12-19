import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { en } from './en'

const ROOT = fileURLToPath(new URL('../../../..', import.meta.url))
const SCANNED = ['layers', 'playground']
const SKIPPED_DIRS = new Set(['node_modules', '.nuxt', '.output', '.data', 'dist'])
const SOURCE = /\.(ts|vue|mjs)$/
const CATALOG_FILES = /[\\/]admin[\\/]app[\\/]i18n[\\/](de|en)\.ts$/
const TEST_FILE = /(\.test\.ts|[\\/]__fixtures__[\\/]|[\\/]e2e[\\/])/
const KEY_SHAPE = /^[a-z][A-Za-z0-9]*(\.[A-Za-z0-9_-]+)+$/

function sourceFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    if (SKIPPED_DIRS.has(entry)) continue
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) out.push(...sourceFiles(full))
    else if (SOURCE.test(entry) && !CATALOG_FILES.test(full) && !TEST_FILE.test(full)) out.push(full)
  }
  return out
}

const sources = SCANNED.flatMap((dir) => sourceFiles(join(ROOT, dir))).map((file) => ({ file, text: readFileSync(file, 'utf8') }))

const T_CALL = /(?:^|[^\w.])(?:\$t|t|deps\.t|ctx\.t|[\w]+\.t)\(\s*(['"])([^'"\n]+)\1/g

function calledKeys(): Array<{ file: string, key: string }> {
  const found: Array<{ file: string, key: string }> = []
  for (const { file, text } of sources) {
    for (const match of text.matchAll(T_CALL)) found.push({ file, key: match[2]! })
    for (const match of text.matchAll(/\btranslate\(\s*[\w.$]+\s*,\s*(['"])([^'"\n]+)\1/g)) found.push({ file, key: match[2]! })
  }
  return found.filter(({ key }) => KEY_SHAPE.test(key))
}

const QUOTED = /(['"`])([A-Za-z][A-Za-z0-9]*(?:\.[A-Za-z0-9_-]+)+)\1/g
const TEMPLATE = /`([^`\n]*\$\{[^`\n]*)`/g

function literals(): { exact: Set<string>, templates: RegExp[] } {
  const exact = new Set<string>()
  const templates: RegExp[] = []
  for (const { text } of sources) {
    for (const match of text.matchAll(QUOTED)) exact.add(match[2]!)
    for (const match of text.matchAll(TEMPLATE)) {
      const pattern = match[1]!.split(/\$\{[^}]*\}/).map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[A-Za-z0-9._-]+')
      if (/^[a-z][A-Za-z0-9]*\\\./.test(pattern)) templates.push(new RegExp(`^${pattern}$`))
    }
  }
  return { exact, templates }
}

const SUFFIXED = /(One|Plural|_zero|_one|_two|_few|_many|_other)$/

function referenced(key: string, exact: Set<string>, templates: RegExp[]): boolean {
  if (exact.has(key) || templates.some((template) => template.test(key))) return true
  const base = key.replace(SUFFIXED, '')
  return base !== key && referenced(base, exact, templates)
}

const UNREFERENCED = [
  'combobox.toggle_options',
  'common.help',
  'dash.mode.collection',
  'deadRefs.blockBadge',
  'deadRefs.fieldNote',
  'deadRefs.listWarning',
  'editor.editRecord',
  'editor.fixBlockContent',
  'editor.publishDraft',
  'editor.publishFailed',
  'editor.publishNotGenerated',
  'editor.quarantined.desc',
  'editor.quarantined.title',
  'editorStatus.live.liveS3',
  'editorStatus.live.notBuilt',
  'editorStatus.live.notPublished',
  'editorStatus.live.outdated',
  'editorStatus.live.pending',
  'editorStatus.word.generating',
  'editorStatus.word.notBuilt',
  'editorStatus.word.notPublished',
  'editorStatus.word.outdated',
  'field.datetime.range_end',
  'field.datetime.range_start',
  'field.linkPicker.loadError',
  'field.media.move_earlier',
  'field.media.move_later',
  'field.media.moved',
  'field.media.replace',
  'field.media.select',
  'filter.bool.false',
  'filter.bool.true',
  'filter.op.contains',
  'filter.op.eq',
  'filter.op.gt',
  'filter.op.gte',
  'filter.op.lt',
  'filter.op.lte',
  'filter.op.ne',
  'filter.op.notContains',
  'filter.opDate.gt',
  'filter.opDate.gte',
  'filter.opDate.lt',
  'filter.opDate.lte',
  'filter.operator',
  'gallery.lede.after',
  'gallery.lede.before',
  'gallery.title',
  'history.label',
  'insights.configFilterPlaceholder',
  'insights.secretBadge',
  'list.actionConfirm',
  'list.actionDone',
  'list.col.createdAt',
  'list.col.id',
  'list.columns',
  'list.columnsReset',
  'list.createLocale',
  'list.deadRefs',
  'list.editLocale',
  'list.filter',
  'list.filterClearAll',
  'list.filterPlaceholder',
  'list.noFilters',
  'list.noMatch.desc',
  'list.noMatch.title',
  'list.opFailed',
  'list.quarantined',
  'list.quarantined_one',
  'list.quarantined_other',
  'list.refCheckFailed',
  'list.removeFilter',
  'list.translations',
  'localeBar.copyInto',
  'media.clear',
  'media.clipboardCopied',
  'media.clipboardCut',
  'media.clipboardItem',
  'media.clipboardItems',
  'media.conflictFileExists',
  'media.conflictFolderExists',
  'media.conflictItems_one',
  'media.conflictItems_other',
  'media.conflictTitleCopy',
  'media.conflictTitleMove',
  'media.conflicts.applyAll',
  'media.conflicts.desc_one',
  'media.conflicts.desc_other',
  'media.conflicts.newName',
  'media.conflicts.overwrite',
  'media.conflicts.overwriteAll',
  'media.conflicts.rename',
  'media.conflicts.renameAll',
  'media.conflicts.skip',
  'media.conflicts.skipAll',
  'media.conflicts.title',
  'media.error.load',
  'media.error.relocate',
  'media.error.relocateConflict',
  'media.keepBoth',
  'media.loadMore',
  'media.menu.copy',
  'media.menu.cut',
  'media.menu.deleteN',
  'media.menu.paste',
  'media.menu.pasteInto',
  'media.menu.trashN',
  'media.pasteHere',
  'media.replace',
  'media.skip',
  'media.truncated',
  'media.upload.signInNewTab',
  'media.usageWarning',
  'mediaViewer.aiNote',
  'mediaViewer.aiNoteHint',
  'mediaViewer.aiSourceType.algorithmicallyEnhanced',
  'mediaViewer.aiSourceType.compositeWithTrainedAlgorithmicMedia',
  'mediaViewer.aiSourceType.trainedAlgorithmicMedia',
  'mediaViewer.aiSourceTypeHint',
  'mediaViewer.aiSourceTypeLabel',
  'pageSettings.slugAuto',
  'pageSettings.slugHint',
  'pageSettings.slugLabel',
  'pageSettings.statusDraft',
  'pageSettings.statusHint',
  'pageSettings.statusLabel',
  'pageSettings.statusPublished',
  'preview.label',
  'refs.colReason',
  'refs.conflictAfterPrecheck',
  'refs.lede',
  'refs.reason.missing',
  'refs.reason.unpublished',
  'richtext.alignCenter',
  'richtext.alignLeft',
  'richtext.alignRight',
  'richtext.justify',
  'richtext.redo',
  'richtext.undo',
  'seo.author',
  'seo.authorHint',
  'seo.keywords',
  'seo.keywordsHint',
  'seo.publishedDate',
  'seo.publishedDateHint',
  'seo.socialImage',
  'seo.socialImageHint',
  'tree.empty',
  'users.changePassword',
  'users.roleAdd',
  'users.roleAdmin',
  'users.roleEditor',
  'users.roleName',
]

describe('admin catalogue usage', () => {
  it('has a catalogue entry for every literal key passed to t()', () => {
    const missing = calledKeys().filter(({ key }) => !(key in en)).map(({ file, key }) => `${file.slice(ROOT.length)}: ${key}`)
    expect(missing).toEqual([])
  })

  it('finds a literal key in the sources it scans', () => {
    expect(calledKeys().length).toBeGreaterThan(500)
  })

  it('has a reference in the sources for every catalogue key outside the list of unreferenced keys', () => {
    const { exact, templates } = literals()
    const unreferenced = Object.keys(en).filter((key) => !referenced(key, exact, templates))
    expect(unreferenced.filter((key) => !UNREFERENCED.includes(key))).toEqual([])
  })

  it('lists only catalogue keys that are still unreferenced', () => {
    const { exact, templates } = literals()
    const stale = UNREFERENCED.filter((key) => !(key in en) || referenced(key, exact, templates))
    expect(stale).toEqual([])
  })
})
