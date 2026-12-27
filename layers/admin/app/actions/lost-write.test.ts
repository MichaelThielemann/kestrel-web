import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import { runAction } from '#kestrel-core/app/utils/actions'
import { logoutAndReset } from '../composables/useAuth'
import { plainText, type DisplayText } from '../utils/display-text'
import { capabilityResolver } from '../utils/capabilities'
import { fakeDeps, fullAccessSchema } from './__fixtures__/fake-deps'
import { bulkDelete } from './list'
import type { ActionDeps } from './types'
import {
  eventsAbandon,
  linksRebuild,
  migrationsApply,
  publishAll,
  replicationRestore,
  replicationSnapshot,
  userUpdate,
} from './system'

vi.mock('#kestrel/consumer-admin-i18n', () => ({ default: {} }))
vi.mock('#kestrel/field-types', () => ({ default: {} }))

const capabilities = capabilityResolver({
  ...fullAccessSchema,
  capabilities: {
    ...fullAccessSchema.capabilities,
    applyMigrations: { method: 'POST', path: '/admin/migrations/apply' },
    eventsAbandon: { method: 'POST', path: '/admin/events/:id/abandon' },
  },
})

const lost = () =>
  new ApiError(0, 'Request failed', 'INTERNAL', false, undefined, undefined, undefined, { reached: false, write: true })

const ops = () => {
  const errors: DisplayText[] = []
  return {
    errors,
    busy: () => false,
    setBusy: () => {},
    setError: (text: DisplayText | null) => {
      if (text !== null) errors.push(text)
    },
  }
}

const saidBy = (mock: { mock: { calls: DisplayText[][] } }): string =>
  mock.mock.calls.map(([text = '']) => plainText(text)).join(' ')

describe('a write without an answer names what was written', () => {
  const refresh = () => {}

  it.each<[string, (deps: ActionDeps) => Promise<unknown>]>([
    ['outcome.snapshot', (deps) => runAction(replicationSnapshot, { deps, ops: ops(), refresh, onNotFound: () => {} })],
    [
      'outcome.backupRestore',
      (deps) =>
        runAction(replicationRestore, { deps, ops: ops(), refresh, confirmed: true, point: { generation: 'g' } }),
    ],
    ['outcome.migrations', (deps) => runAction(migrationsApply, { deps, ops: ops(), refresh, confirmed: true })],
    ['outcome.publishAll', (deps) => runAction(publishAll, { deps, ops: ops() })],
    ['outcome.linksRebuild', (deps) => runAction(linksRebuild, { deps, ops: ops(), refresh })],
  ])('%s', async (key, run) => {
    const { deps, toast } = fakeDeps([lost()], capabilities)
    await run(deps)
    expect(saidBy(toast.error)).toContain(key)
  })

  it('names the run that was to be discarded', async () => {
    const port = ops()
    const { deps } = fakeDeps([lost()], capabilities)
    await runAction(eventsAbandon, { deps, ops: port, refresh, id: 'r1' })
    expect(port.errors.map(plainText).join(' ')).toContain('outcome.eventAbandon')
  })

  it('names the password of a user', async () => {
    const port = ops()
    const { deps } = fakeDeps([lost()], capabilities)
    await runAction(userUpdate, {
      deps,
      ops: port,
      refresh,
      userId: 'u1',
      username: 'a',
      roles: [],
      active: true,
      password: 'long-enough-password',
      passwordConfirm: 'long-enough-password',
      initial: { username: 'a', roles: [], active: true },
    })
    expect(port.errors.map(plainText).join(' ')).toContain('outcome.userPassword')
  })

  it('names the entry that was to be deleted', async () => {
    const { deps, toast } = fakeDeps([null, lost()])
    await runAction(bulkDelete, {
      deps,
      collection: 'pages',
      ids: ['a', 'b'],
      names: () => 'Home',
      confirmed: true,
      ops: ops(),
      refresh,
    })
    expect(saidBy(toast.error)).toContain('outcome.entryDelete')
  })

  it('says that the sign-out is unknown', async () => {
    const toast = { error: vi.fn() }
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {})
    await logoutAndReset({
      call: () => Promise.reject(lost()),
      reset: () => {},
      navigate: () => {},
      toast,
      t: (key: string) => key,
    })
    expect(saidBy(toast.error)).toContain('outcome.signOut')
    errorLog.mockRestore()
  })
})
