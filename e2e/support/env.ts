import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url))
export const PORT = Number(process.env.KESTREL_E2E_PORT ?? 3091)
if (PORT === 3000 || PORT === 3005) throw new Error(`port ${PORT} is reserved; choose another KESTREL_E2E_PORT`)
export const BASE_URL = `http://127.0.0.1:${PORT}`
/** The ports of the servers the specs start beside the shared one, so that no two specs share a port. */
export const EXTRA_PORTS = {
  secondFactor: PORT + 1,
  hsts: PORT + 2,
  siteCsp: PORT + 3,
  populated: PORT + 4,
  adminCspReportOnly: PORT + 5,
  adminCspOff: PORT + 6,
  adminCspDirectives: PORT + 7,
  transfer: PORT + 8,
  mainLinks: PORT + 9,
  layerMigrations: PORT + 10,
  inbox: PORT + 11,
  workingCopy: PORT + 12,
  workingCopyImport: PORT + 13,
  recordHeader: PORT + 14,
  sessionDialogs: PORT + 15,
  schedulePicker: PORT + 16,
  missedStep: PORT + 17,
  presenceLists: PORT + 18,
  presenceListsOff: PORT + 19,
  recordHeaderChanges: PORT + 20,
  openEntry: PORT + 21,
  selectAllHits: PORT + 22,
  workflowRepeat: PORT + 23,
  selectAllMedia: PORT + 24,
  inputsWorkflow: PORT + 25,
  refusedExport: PORT + 26,
  emptiedTexts: PORT + 27,
  fieldGrants: PORT + 28,
  accountRights: PORT + 29,
} as const
/** The public site URL the playground server is started with outside the visual run, whose recorded editor screenshots have none: the origin of every sitemap entry and canonical link. */
export const SITE_URL = 'https://www.example.test'
export const WORK_DIR = process.env.KESTREL_E2E_WORK_DIR ?? join(tmpdir(), `kestrel-e2e-${PORT}`)
export const SERVER_LOG = join(REPO_ROOT, 'e2e', 'server.log')
/** The public directory the playground is built with for the e2e runs: a `robots.txt` of the site's own, which the server answers in place of the exported one. */
export const PUBLIC_DIR = join(REPO_ROOT, 'e2e', 'fixtures', 'public')
/** A layer with blocks only the browser specs need; the screenshot run is built without it. */
export const LAYER_DIR = join(REPO_ROOT, 'e2e', 'fixtures', 'layer')
export const DATA_DIR = join(WORK_DIR, 'data')
export const SITE_DIR = join(DATA_DIR, 'blobs', 'site')
export const SEED_FILE = join(WORK_DIR, 'seed.json')
export const ADMIN_STATE = join(WORK_DIR, 'admin-state.json')
export const EDITOR_STATE = join(WORK_DIR, 'editor-state.json')

/** The Playwright image, pinned by digest, that screenshot baselines are recorded and compared in. */
export const VISUAL_IMAGE =
  'mcr.microsoft.com/playwright:v1.63.0-noble@sha256:eff16c30e6f3f4af0a03fa4b706120d5e9b0891c344a27d64559aff5900a4a27'

export const ADMIN = { username: 'admin', password: 'change-me' }
export const EDITOR = { username: 'editor', password: 'editor-passphrase' }
