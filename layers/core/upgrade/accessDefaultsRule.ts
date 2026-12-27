import { join } from 'node:path'
import type { Finding, SourceRule } from '@michaelthielemann/kestrel-upgrade/plugin'
import { docsAnchor } from './ruleHelpers'

const RULE = 'runtime/access-defaults'

interface ChangedDefault {
  key: string
  variable: string
  message: string
  suggestion: string
}

const CHANGED: readonly ChangedDefault[] = [
  {
    key: 'probeDetails',
    variable: 'NUXT_KESTREL_ACCESS_PROBE_DETAILS',
    message:
      '/api/health and /api/ready answer error, state and uptimeSeconds only to a signed-in user with system.manage from inside the admin list; every other caller gets { ok } or { ready } and, on a 503 of /api/ready, code',
    suggestion:
      'a monitor that reads error, state or uptimeSeconds without signing in needs NUXT_KESTREL_ACCESS_PROBE_DETAILS=all',
  },
  {
    key: 'siteCredentials',
    variable: 'NUXT_KESTREL_ACCESS_SITE_CREDENTIALS',
    message:
      'while an admin list is set, a site request from outside it reaches its handler without Authorization and the session cookie and is answered as anonymous',
    suggestion:
      'a client outside the admin list that reads drafts or closed collections with a token or a session needs its address in the admin list, or NUXT_KESTREL_ACCESS_SITE_CREDENTIALS=all',
  },
  {
    key: 'hstsMaxAge',
    variable: 'NUXT_KESTREL_HSTS_MAX_AGE',
    message:
      'the production server sends Strict-Transport-Security: max-age=31536000 on every answer while the session cookie is marked Secure',
    suggestion:
      'a proxy that sets HSTS itself needs proxy_hide_header Strict-Transport-Security, or set NUXT_KESTREL_HSTS_MAX_AGE=0; a site also reached over plain HTTP sets 0',
  },
]

/**
 * Runtime defaults of the layer's access hardening that a project coming from 3.x meets as new behaviour, one
 * information finding each. A project's `nuxt.config.ts` that names the key sets the value itself and is not told
 * about it; a value set only through the environment is invisible to the rule, so the finding stays a note.
 */
export const accessDefaultsRule: SourceRule = {
  id: RULE,
  since: '4.0.0',
  needs: 'source',
  check(ctx) {
    const nuxtConfig = ctx.readFile(join(ctx.root, 'nuxt.config.ts')) ?? ''
    return CHANGED.filter((entry) => !new RegExp(`(?<![\\w$])${entry.key}(?![\\w$])`).test(nuxtConfig)).map(
      (entry): Finding => ({
        id: `${RULE}:${entry.key}`,
        rule: RULE,
        severity: 'info',
        tier: 'source',
        where: {},
        message: `${entry.variable} has a new default: ${entry.message}`,
        suggestion: entry.suggestion,
        fix: { kind: 'none' },
        docs: docsAnchor('runtime-access-defaults'),
      }),
    )
  },
}
