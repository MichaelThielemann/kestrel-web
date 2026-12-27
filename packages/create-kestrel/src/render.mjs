import {
  INSIGHTS_FEATURE,
  MFA_FEATURE,
  MIGRATIONS_FEATURE,
  REDIRECTS_FEATURE,
  REPLICATION_FEATURE,
  WORKFLOW_FEATURE,
} from './features.mjs'

const TOKEN_PATTERN = /__[A-Z0-9_]+__/g

export const INSTALL_COMMANDS = { pnpm: 'pnpm install', npm: 'npm install', yarn: 'yarn', bun: 'bun install' }
export const RUN_PREFIXES = { pnpm: 'pnpm', npm: 'npm run', yarn: 'yarn', bun: 'bun run' }
export const EXEC_PREFIXES = { pnpm: 'pnpm exec', npm: 'npm exec --no --', yarn: 'yarn', bun: 'bun run' }

const S3_PLACEHOLDERS = {
  S3_BUCKET: 'your-bucket',
  S3_ENDPOINT: 'https://s3.example.com',
  S3_REGION: 'eu-central-1',
  S3_ACCESS_KEY_ID: '',
  S3_SECRET_ACCESS_KEY: '',
}

export function renderTemplate(source, values) {
  const kept = []
  for (const line of source.split('\n')) {
    const tokens = line.match(TOKEN_PATTERN)
    if (tokens === null) {
      kept.push(line)
      continue
    }
    let dropped = false
    for (const token of tokens) {
      const name = token.slice(2, -2)
      if (!(name in values)) throw new Error(`create-kestrel: the template uses an unknown placeholder ${token}`)
      if (values[name] === null) dropped = true
    }
    if (dropped) continue
    kept.push(line.replace(TOKEN_PATTERN, (token) => values[token.slice(2, -2)]))
  }
  return kept.join('\n')
}

function jsonList(entries) {
  return `[${entries.map((entry) => JSON.stringify(entry)).join(', ')}]`
}

export function orderedLocales(defaultLocale, locales) {
  return [defaultLocale, ...locales.filter((locale) => locale !== defaultLocale)]
}

export function templateValues(answers, versions) {
  const insights = answers.features.includes(INSIGHTS_FEATURE)
  const s3 = answers.blobstore === 's3'
  const replication = answers.features.includes(REPLICATION_FEATURE)
  const locales = orderedLocales(answers.defaultLocale, answers.locales)

  return {
    PROJECT_NAME: answers.name,
    PACKAGE_MANAGER: answers.packageManager,
    PACKAGE_MANAGER_PIN: answers.packageManager === 'pnpm' ? versions.pnpm : null,
    INSTALL_COMMAND: INSTALL_COMMANDS[answers.packageManager],
    DEV_COMMAND: `${RUN_PREFIXES[answers.packageManager]} dev`,
    BUILD_COMMAND: `${RUN_PREFIXES[answers.packageManager]} build`,
    CHECK_COMMAND: `${RUN_PREFIXES[answers.packageManager]} check`,
    TYPECHECK_COMMAND: `${RUN_PREFIXES[answers.packageManager]} typecheck`,
    KESTREL_COMMAND: `${EXEC_PREFIXES[answers.packageManager]} kestrel`,
    KESTREL_WEB_VERSION: versions.kestrelWeb,
    KESTREL_VERSION: versions.kestrel,
    KESTREL_CLI_VERSION: versions.kestrelCli,
    NUXT_VERSION: versions.nuxt,
    VUE_VERSION: versions.vue,
    VUE_ROUTER_VERSION: versions.vueRouter,
    TYPESCRIPT_VERSION: versions.typescript,
    VUE_TSC_VERSION: versions.vueTsc,
    INSIGHTS_VERSION: insights ? versions.insights : null,
    VUE_FLOW_VERSION: insights ? versions.vueFlow : null,
    DAGRE_VERSION: insights ? versions.dagre : null,
    LOCALES: jsonList(locales),
    DEFAULT_LOCALE: JSON.stringify(locales[0]),
    TIME_ZONE: JSON.stringify(answers.timeZone),
    FEATURES: jsonList(answers.features),
    MIGRATIONS_IMPORT: answers.features.includes(MIGRATIONS_FEATURE) ? 'migrations' : null,
    MIGRATIONS: answers.features.includes(MIGRATIONS_FEATURE) ? '{ migrations }' : null,
    SEARCH: answers.features.includes('delivery') ? 'true' : null,
    AUDIT: answers.features.includes('audit') ? '{ retentionDays: 90 }' : null,
    MFA_KEY: answers.features.includes(MFA_FEATURE) ? '' : null,
    DEVICE_KEY: '',
    REDIRECTS_TYPE: answers.features.includes(REDIRECTS_FEATURE)
      ? '{ kind: "single", fields: { rules: { type: "json" } } }'
      : null,
    PAGES_EDITOR_GRANTS: answers.features.includes(WORKFLOW_FEATURE)
      ? '"pages.read", "pages.write", "pages.manage", "pages.publish"'
      : '"pages.read", "pages.write", "pages.manage"',
    ADMIN_USER: JSON.stringify(answers.adminUser),
    CONFIG_IMPORTS: replication
      ? 'adminPasswordHash, envBlobstore, envReplication, envRobots, kestrelDataDir'
      : 'adminPasswordHash, envBlobstore, envRobots, kestrelDataDir',
    ENV_REPLICATION: replication ? 'envReplication()' : null,
    REPLICA_SITE_ID_NOTE: replication
      ? "Required: the name of this environment's replica. Give every environment its own value, so that one never restores or overwrites another's data; the server does not start without it"
      : null,
    REPLICA_SITE_ID: replication ? '' : null,
    BLOBSTORE: answers.blobstore,
    S3_BUCKET: s3 ? S3_PLACEHOLDERS.S3_BUCKET : null,
    S3_ENDPOINT: s3 ? S3_PLACEHOLDERS.S3_ENDPOINT : null,
    S3_REGION: s3 ? S3_PLACEHOLDERS.S3_REGION : null,
    S3_ACCESS_KEY_ID: s3 ? S3_PLACEHOLDERS.S3_ACCESS_KEY_ID : null,
    S3_SECRET_ACCESS_KEY: s3 ? S3_PLACEHOLDERS.S3_SECRET_ACCESS_KEY : null,
  }
}

const ADMIN_ALLOWLIST_LINES = [
  '# Addresses or CIDR ranges, comma separated, that may reach /admin and sign in; empty means open to everyone',
  '# NUXT_KESTREL_ACCESS_ADMIN=',
]

export function envFile(answers, passwordHash, mfaKey, deviceKey) {
  const lines = [`KESTREL_ADMIN_PASSWORD_HASH=${passwordHash}`, `KESTREL_BLOBSTORE=${answers.blobstore}`]
  if (answers.features.includes(MFA_FEATURE)) lines.push(`KESTREL_MFA_KEY=${mfaKey}`)
  lines.push(`KESTREL_DEVICE_KEY=${deviceKey}`)
  if (answers.features.includes(REPLICATION_FEATURE)) lines.push(`KESTREL_REPLICA_SITE_ID=${answers.name}-local`)
  if (answers.blobstore === 's3') {
    lines.push(
      `KESTREL_S3_BUCKET=${S3_PLACEHOLDERS.S3_BUCKET}`,
      `KESTREL_S3_ENDPOINT=${S3_PLACEHOLDERS.S3_ENDPOINT}`,
      `KESTREL_S3_REGION=${S3_PLACEHOLDERS.S3_REGION}`,
      'KESTREL_S3_ACCESS_KEY_ID=',
      'KESTREL_S3_SECRET_ACCESS_KEY=',
    )
  }
  lines.push(...ADMIN_ALLOWLIST_LINES)
  return `${lines.join('\n')}\n`
}
