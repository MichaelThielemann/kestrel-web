export const ALL_FEATURES = [
  'sanitizeSvg',
  'references',
  'links',
  'delivery',
  'redirects',
  'images',
  'replication',
  'migrations',
  'audit',
  'insights',
  'eventsQueue',
  'workflow',
  'revisions',
  'trash',
  'mfa',
  'presence',
  'inbox',
  'transfer',
  'bulk',
]

export const DEFAULT_FEATURES = [
  'sanitizeSvg',
  'references',
  'links',
  'delivery',
  'redirects',
  'images',
  'audit',
  'insights',
  'eventsQueue',
  'revisions',
]

export const FEATURE_SUMMARY = {
  sanitizeSvg: 'sanitize uploaded SVGs and serve them inline',
  references: 'track which page or media a record points at',
  links: 'extract and check the links inside page bodies',
  delivery: 'render published pages to the blobstore as static HTML (adds sanitizeSvg)',
  redirects: 'editable redirect rules',
  images: 'derived image variants for the sizes your blocks declare',
  replication: 'periodic snapshots of the SQLite database',
  migrations: 'run content migrations from the admin',
  audit: 'persist sign-ins, failed sign-ins, account changes, denied and rate-limited requests',
  insights: 'the /admin/insights page (needs three extra packages)',
  eventsQueue: 'durable event queue instead of inline delivery',
  workflow: 'named publishing steps with comments, schedules and a status history instead of the plain status field',
  revisions: 'version history for every multi collection',
  trash: 'a trash for deleted documents and removed translations; restore within 30 days',
  mfa: 'a second sign-in factor (authenticator app codes) every account sets up at its first sign-in; recommended when the admin is reachable from the internet',
  presence: 'every editor names the other people editing the same record (held in memory, per process)',
  inbox:
    'a bell in the admin bar with messages to the signed-in user: changes others make to their account, finished and failed imports and exports, and bulk jobs that did not go through',
  transfer: 'import and export the whole site as a file from System → Import/Export (adds eventsQueue)',
  bulk: 'publish, take back, delete or restore many entries, and move or delete many files, as a job the server runs on its own, after the browser tab is closed too',
}

export const INSIGHTS_FEATURE = 'insights'
export const MIGRATIONS_FEATURE = 'migrations'
export const MFA_FEATURE = 'mfa'
export const REDIRECTS_FEATURE = 'redirects'
export const REPLICATION_FEATURE = 'replication'
export const WORKFLOW_FEATURE = 'workflow'

const IMPLIED_FEATURES = { delivery: ['sanitizeSvg'], transfer: ['eventsQueue'] }
const BASE_FEATURES = new Set(['ratelimit'])

export function normalizeFeatures(requested) {
  const known = new Set(ALL_FEATURES)
  const unknown = requested.filter((feature) => !known.has(feature) && !BASE_FEATURES.has(feature))
  const wanted = new Set(requested.filter((feature) => known.has(feature)))
  for (const feature of [...wanted]) for (const implied of IMPLIED_FEATURES[feature] ?? []) wanted.add(implied)
  const selected = ALL_FEATURES.filter((feature) => wanted.has(feature))
  return { features: selected, unknown }
}
