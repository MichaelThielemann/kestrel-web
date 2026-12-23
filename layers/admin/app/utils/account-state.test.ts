import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

const RESET = [
  'kestrel-schema',
  'kestrel-insights',
  'kestrel-admin-inbox-unread',
  'kestrel-admin-inbox-items',
  'kestrel-admin-inbox-status',
  'kestrel-admin-inbox-total',
  'kestrel-admin-inbox-loading-more',
  'kestrel-admin-inbox-failure',
  'kestrel-admin-inbox-action-failure',
  'kestrel-admin-inbox-seq',
  'kestrel-admin-inbox-applied',
  'kestrel-admin-inbox-account',
  'kestrel-admin-dead-letter-count',
  'kestrel-admin-dead-letter-seq',
  'kestrel-admin-dead-letter-applied',
  'kestrel-admin-search-open',
  'kestrel-account-epoch',
  'composables/useToast.ts:store',
  'composables/useTransferTracker.ts:tracked',
  'composables/useTransferTracker.ts:latest',
  'composables/useTransferTracker.ts:known',
  'composables/useTransferTracker.ts:loadedFor',
  'utils/record-lists.ts:lists',
  'utils/record-lists.ts:generation',
]

const INDEPENDENT: Record<string, string> = {
  'kestrel-auth': 'the account itself',
  'kestrel-signing-out': 'set and cleared by the sign-out and the next sign-in',
  'kestrel-boot-failed': 'whether the app could start',
  'kestrel-boot-error': 'whether the app could start',
  'kestrel-boot-checked': 'whether the app could start',
  'kestrel-idle-limit': 'a server setting, read again with each session',
  'kestrel-idle-session-ended': 'tells the sign-in page why it is shown',
  'kestrel-upload-limit': 'a server setting',
  'kestrel-upload-limit-pixels': 'a server setting',
  'kestrel-upload-limit-fetched': 'a server setting',
  'kestrel-upload-limit-error': 'a server setting',
  'kestrel-min-password-length': 'a server setting',
  'kestrel-min-password-length-fetched': 'a server setting',
  'kestrel-min-password-length-settled': 'a server setting',
  'kestrel-admin-search-apple': 'the platform',
  'actions/define.ts:registeredUiStepNames': 'registered code',
  'composables/useAdminLang.ts:langCookies': 'a browser preference',
  'composables/useAdminPortal.ts:hostElement': 'a DOM element',
  'composables/useMediaChanges.ts:listeners': 'mounted components, removed with them',
  'composables/useMediaChanges.ts:removedListeners': 'mounted components, removed with them',
  'composables/useMediaChanges.ts:framedListeners': 'mounted components, removed with them',
  'composables/useMediaChanges.ts:stateListeners': 'mounted components, removed with them',
  'composables/useMediaChanges.ts:sent': 'requests under way, removed when they settle',
  'composables/useMediaViewSwitch.ts:handedOver': 'where the focus goes',
  'composables/usePresence.ts:pendingLeaves': 'requests under way, removed when they settle',
  'composables/usePresence.ts:live': 'mounted editors, removed with them',
  'composables/useSchema.ts:loadInFlight': 'shared only within one schema generation',
  'composables/useSchema.ts:refreshInFlight': 'shared only within one schema generation',
  'composables/useSchema.ts:lastRefreshedAt': 'ignored while no schema is loaded',
  'composables/useStoredToggle.ts:toggles': 'browser preferences',
  'composables/useUnsavedGuard.ts:dirtyChecks': 'mounted editors, removed with them',
  'composables/useUnsavedGuard.ts:bypassUntil': 'one navigation',
  'utils/account-state.ts:held': 'the account itself',
  'utils/account-state.ts:leaving': 'ends with the page',
  'utils/account-state.ts:flushes': 'mounted editors, removed with them',
  'utils/draft-store.ts:browserStore': 'drafts are keyed by account',
  'utils/insights-format.ts:unitFormats': 'number formats',
  'utils/library.ts:decimalFormats': 'number formats',
  'utils/list-cell.ts:dateTimeFormats': 'date formats',
  'utils/pixel-limit.ts:known': 'dimensions of local files',
  'utils/reveal-above-toasts.ts:releaseRoom': 'scroll position',
  'utils/reveal-above-toasts.ts:generation': 'scroll position',
  'utils/richtext-loss.ts:fullSchema': 'the editor schema of the code',
  'utils/time-zones.ts:spellings': 'time zone names',
  'utils/time-zones.ts:offsets': 'time zone names',
}

const MODULE_STATE = /^(?:export )?(?:const (\w+)[^=\n]*= *(?:(?:ref|shallowRef|reactive)\b|new (?:Weak)?(?:Map|Set)(?:<.*>)?\(\))|let (\w+))/gm
const STATE_KEY = /useState(?:<[^(]*>)?\(\s*(?:'([^']+)'|([A-Z_]+))/g

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return sources(path)
    return /\.(ts|vue)$/.test(entry.name) && !/\.test\.ts$/.test(entry.name) ? [path] : []
  })
}

function sharedState(): string[] {
  const files = sources(ROOT).map((path) => ({ file: relative(ROOT, path), text: readFileSync(path, 'utf8') }))
  const constant = (name: string) => files.map(({ text }) => new RegExp(`const ${name} = '([^']+)'`).exec(text)?.[1]).find(Boolean) ?? name
  const found = new Set<string>()
  for (const { file, text } of files) {
    for (const [, literal, name] of text.matchAll(STATE_KEY)) found.add(literal ?? constant(name ?? ''))
    if (file.endsWith('.ts')) for (const [, held, variable] of text.matchAll(MODULE_STATE)) found.add(`${file}:${held ?? variable ?? ''}`)
  }
  return [...found].sort()
}

describe('shared state and a change of account', () => {
  it('has every shared state either reset or marked as independent of the account', () => {
    expect(sharedState()).toEqual([...RESET, ...Object.keys(INDEPENDENT)].sort())
  })
})
