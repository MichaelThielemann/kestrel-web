import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { preferenceCookieOptions } from './usePreferenceCookie'

const ADMIN_APP = fileURLToPath(new URL('..', import.meta.url))
const HELPER = 'composables/usePreferenceCookie.ts'

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) return entry === 'node_modules' ? [] : sourceFiles(full)
    return /\.(ts|vue)$/.test(entry) && !/\.test\.ts$/.test(entry) ? [full] : []
  })
}

describe('preferenceCookieOptions', () => {
  it('sets Secure over HTTPS', () => {
    expect(preferenceCookieOptions('https:').secure).toBe(true)
  })

  it('leaves Secure off over plain HTTP', () => {
    expect(preferenceCookieOptions('http:').secure).toBe(false)
  })

  it('always sends SameSite=Strict on the site-wide path', () => {
    expect(preferenceCookieOptions('http:')).toMatchObject({ sameSite: 'strict', path: '/' })
    expect(preferenceCookieOptions('https:')).toMatchObject({ sameSite: 'strict', path: '/' })
  })
})

describe('admin cookies', () => {
  it('are all set through usePreferenceCookie', () => {
    const offenders = sourceFiles(ADMIN_APP)
      .map((file) => relative(ADMIN_APP, file))
      .filter((file) => file !== HELPER)
      .filter((file) => /\buseCookie\s*[<(]/.test(readFileSync(join(ADMIN_APP, file), 'utf8')))
    expect(offenders).toEqual([])
  })
})
