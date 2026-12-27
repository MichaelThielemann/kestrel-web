import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { resolveOptions } from './src/args.mjs'
import { DEFAULT_FEATURES } from './src/features.mjs'
import { PromptError, collectAnswers } from './src/prompts.mjs'
import { tempDir } from '../../test-setup/temp-dir.ts'

interface Script {
  answers: string[]
  secrets: string[]
}

function scriptedIo({ answers, secrets }: Script) {
  const asked: string[] = []
  const written: string[] = []
  const pendingAnswers = [...answers]
  const pendingSecrets = [...secrets]
  const io = {
    ask: (question: string) => {
      asked.push(question)
      return Promise.resolve(pendingAnswers.shift() ?? '')
    },
    secret: (question: string) => {
      asked.push(question)
      return Promise.resolve(pendingSecrets.shift() ?? '')
    },
    write: (line: string) => {
      written.push(line)
    },
  }
  return { io, asked, written }
}

function options(argv: string[]) {
  const { options: resolved, errors } = resolveOptions(argv, {})
  expect(errors).toEqual([])
  return resolved
}

describe('collectAnswers', () => {
  it('takes every default when the operator only presses enter', async () => {
    const { io } = scriptedIo({ answers: [], secrets: ['long-enough-phrase', 'long-enough-phrase'] })
    const answers = await collectAnswers(io, options([]), 'npm')
    expect(answers).toMatchObject({
      directory: resolve('my-site'),
      name: 'my-site',
      packageManager: 'npm',
      defaultLocale: 'en',
      locales: ['en'],
      timeZone: 'UTC',
      features: DEFAULT_FEATURES,
      blobstore: 'filesystem',
      adminUser: 'admin',
      password: 'long-enough-phrase',
      generated: false,
    })
  })

  it('recommends the second factor in the feature list without preselecting it', async () => {
    const { io, written } = scriptedIo({ answers: [], secrets: ['long-enough-phrase', 'long-enough-phrase'] })
    const answers = await collectAnswers(io, options([]), 'npm')
    const line = written.find((entry) => entry.includes('] mfa '))
    expect(line).toMatch(/^ {2}\[ \] mfa — .*recommended when the admin is reachable from the internet/)
    expect(answers.features).not.toContain('mfa')
  })

  it('reads directory, name, manager, locales, features, blobstore and user from the answers', async () => {
    const { io } = scriptedIo({
      answers: ['Shop Site', 'shop', 'pnpm', 'de', 'en, fr', 'Europe/Berlin', 'references,audit', 's3', 'root'],
      secrets: ['hunter2hunter2', 'hunter2hunter2'],
    })
    const answers = await collectAnswers(io, options([]), 'npm')
    expect(answers).toMatchObject({
      directory: resolve('Shop Site'),
      name: 'shop',
      packageManager: 'pnpm',
      defaultLocale: 'de',
      locales: ['de', 'en', 'fr'],
      timeZone: 'Europe/Berlin',
      features: ['references', 'audit'],
      blobstore: 's3',
      adminUser: 'root',
    })
  })

  it('asks nothing that a flag already answers', async () => {
    const { io, asked } = scriptedIo({ answers: [], secrets: [] })
    const answers = await collectAnswers(
      io,
      options([
        'site',
        '--name',
        'My Site',
        '--pm',
        'bun',
        '--locales',
        'fr,de',
        '--time-zone',
        'Europe/Paris',
        '--features',
        'images',
        '--blobstore',
        's3',
        '--admin-user',
        'ops',
        '--admin-password',
        'long-enough-phrase',
      ]),
      'npm',
    )
    expect(asked).toEqual([])
    expect(answers).toMatchObject({
      name: 'my-site',
      packageManager: 'bun',
      defaultLocale: 'fr',
      locales: ['fr', 'de'],
      timeZone: 'Europe/Paris',
      features: ['images'],
      blobstore: 's3',
      adminUser: 'ops',
      password: 'long-enough-phrase',
    })
  })

  it('repeats the password prompt until both entries match and are long enough', async () => {
    const { io, written } = scriptedIo({
      answers: [],
      secrets: ['too-short', 'long-enough-phrase', 'different1', 'long-enough-phrase', 'long-enough-phrase'],
    })
    const answers = await collectAnswers(io, options([]), 'pnpm')
    expect(answers.password).toBe('long-enough-phrase')
    expect(written).toContain('the password must have at least 12 characters')
    expect(written).toContain('the two passwords differ')
  })

  it('repeats a prompt whose answer is not usable', async () => {
    const { io, written } = scriptedIo({
      answers: ['', '', '', 'Deutsch', 'de'],
      secrets: ['long-enough-phrase', 'long-enough-phrase'],
    })
    const answers = await collectAnswers(io, options([]), 'pnpm')
    expect(answers.defaultLocale).toBe('de')
    expect(written).toContain('"Deutsch" is not a locale code such as "de" or "pt-BR"')
  })

  it('asks again for a time zone the runtime does not know', async () => {
    const { io, asked, written } = scriptedIo({
      answers: ['', '', '', '', '', 'Europe/Berln', 'Europe/Berlin'],
      secrets: ['long-enough-phrase', 'long-enough-phrase'],
    })
    const answers = await collectAnswers(io, options([]), 'pnpm')
    expect(answers.timeZone).toBe('Europe/Berlin')
    expect(written).toContain('"Europe/Berln" is not a time zone name (e.g. Europe/Berlin or UTC). Please try again.')
    expect(written).toContain('Editors enter dates and the site shows them in the site time zone; Enter keeps UTC.')
    expect(asked.filter((question) => question === 'Site time zone')).toHaveLength(2)
  })

  it('asks again for a project directory that is not empty and takes an occupied one with --force', async () => {
    const root = tempDir('kestrel-create-prompts-')
    try {
      const occupied = join(root, 'occupied')
      mkdirSync(occupied)
      writeFileSync(join(occupied, 'package.json'), '{}')
      const free = join(root, 'free')
      const { io, asked, written } = scriptedIo({
        answers: [occupied, free],
        secrets: ['long-enough-phrase', 'long-enough-phrase'],
      })
      const answers = await collectAnswers(io, options([]), 'pnpm')
      expect(answers.directory).toBe(free)
      expect(asked.filter((question) => question === 'Project directory')).toHaveLength(2)
      expect(written.some((line) => line.endsWith('is not empty (package.json) — choose another directory'))).toBe(true)

      const forced = scriptedIo({ answers: [occupied], secrets: ['long-enough-phrase', 'long-enough-phrase'] })
      expect((await collectAnswers(forced.io, options(['--force']), 'pnpm')).directory).toBe(occupied)
      expect(forced.asked.filter((question) => question === 'Project directory')).toHaveLength(1)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it.each([['de, de'], ['en, en']])('asks again when the further locales name one locale twice (%s)', async (twice) => {
    const { io, asked, written } = scriptedIo({
      answers: ['', '', '', '', twice, 'de, fr, en'],
      secrets: ['long-enough-phrase', 'long-enough-phrase'],
    })
    const answers = await collectAnswers(io, options([]), 'pnpm')
    expect(written).toContain('the list names the same locale twice')
    expect(asked.filter((question) => question.startsWith('Further locales'))).toHaveLength(2)
    expect(answers.locales).toEqual(['en', 'de', 'fr'])
  })

  it('treats further locales that differ only in case as one locale', async () => {
    const { io, written } = scriptedIo({
      answers: ['', '', '', '', 'de-DE, de-de', 'de-DE, fr'],
      secrets: ['long-enough-phrase', 'long-enough-phrase'],
    })
    const answers = await collectAnswers(io, options([]), 'pnpm')
    expect(written).toContain('the list names the same locale twice')
    expect(answers.locales).toEqual(['en', 'de-DE', 'fr'])
  })

  it('drops a further locale that repeats the default in another casing', async () => {
    const { io } = scriptedIo({
      answers: ['', '', '', 'de-de', 'de-DE, fr'],
      secrets: ['long-enough-phrase', 'long-enough-phrase'],
    })
    const answers = await collectAnswers(io, options([]), 'pnpm')
    expect(answers.defaultLocale).toBe('de-DE')
    expect(answers.locales).toEqual(['de-DE', 'fr'])
  })

  it('gives up rather than looping forever', async () => {
    const { io } = scriptedIo({ answers: [], secrets: ['x', 'x', 'x', 'x', 'x', 'x', 'x', 'x', 'x', 'x'] })
    await expect(collectAnswers(io, options([]), 'pnpm')).rejects.toBeInstanceOf(PromptError)
  })

  it('generates a password for a non-interactive run and says so', async () => {
    const { io, asked } = scriptedIo({ answers: [], secrets: [] })
    const answers = await collectAnswers(io, options(['--yes']), 'pnpm')
    expect(asked).toEqual([])
    expect(answers.generated).toBe(true)
    expect(answers.timeZone).toBe('UTC')
    expect(answers.password.length).toBeGreaterThanOrEqual(12)
    expect(answers.features).toEqual(DEFAULT_FEATURES)
  })

  it('neither lists nor selects the rate limit, which every preset carries', async () => {
    const interactive = scriptedIo({ answers: [], secrets: ['long-enough-phrase', 'long-enough-phrase'] })
    const asked = await collectAnswers(interactive.io, options([]), 'npm')
    expect(interactive.written.some((entry) => entry.includes('] ratelimit '))).toBe(false)
    expect(asked.features).not.toContain('ratelimit')
    const unattended = await collectAnswers(scriptedIo({ answers: [], secrets: [] }).io, options(['--yes']), 'pnpm')
    expect(unattended.features).not.toContain('ratelimit')
  })

  it('refuses a password from a flag that is too short', async () => {
    const { io } = scriptedIo({ answers: [], secrets: [] })
    await expect(collectAnswers(io, options(['--yes', '--admin-password', 'short']), 'pnpm')).rejects.toBeInstanceOf(
      PromptError,
    )
    await expect(
      collectAnswers(io, options(['--yes', '--admin-password', 'elevenchars']), 'pnpm'),
    ).rejects.toBeInstanceOf(PromptError)
  })

  it('refuses a well-known password from a flag', async () => {
    const { io } = scriptedIo({ answers: [], secrets: [] })
    await expect(collectAnswers(io, options(['--yes', '--admin-password', 'password1234']), 'pnpm')).rejects.toThrow(
      /too common/,
    )
  })
})
