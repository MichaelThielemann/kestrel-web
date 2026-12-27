import type { PresetStep } from '../module-registry'
import type { CustomFieldTypes, HtmlFields } from '../field-types'
import type { PresetEntry } from './compose'
import {
  bodySteps,
  customFieldChecks,
  htmlSanitizeSteps,
  singleEditorRead,
  type CollectionModel,
  type CollectionPipelineUi,
} from './collections'
import { MOUNTS_FIELD } from '../mount-path'
import { linkRules, mountedCollections, mountedPipelines, pageRules, pathPipelines } from './paths'
import { SESSION_TIMES_PIPELINE } from './idle-session'
import { mediaReplacePipelines } from './media-replace'
import { mediaStripPipelines } from './media-strip'
import { mediaTrashPipelines } from './media-trash'

export interface PresetModuleEntry {
  use: string
  config?: unknown
  defaults?: { from: string; values: Record<string, unknown> }
}

export const SETTINGS_PIPELINES = { get: 'getSettings', getAny: 'getAnySettings', set: 'setSettings' } as const

/** How long, in seconds, a password check counts as recent for the actions that change users or restore a backup. */
export const RECENT_AUTH_SECONDS = 300

/** The step every pipeline that changes a user or restores a backup runs after its permission check. */
export const REQUIRE_RECENT_AUTH = `authn.requireRecentAuth:${RECENT_AUTH_SECONDS}`

export interface PresetContext {
  exportDir: string
  homeSlug: string
  /** Whether site-default prefixes the default locale too; the public reads then resolve internal links in that form. */
  prefixPrimary?: boolean
  pagesTranslatable?: boolean
  /** Whether the `eventsQueue` feature is enabled; set once by `definePreset` before the base pipelines are built. */
  eventsQueued?: boolean
  /** Whether the media trash pipelines are composed: media-default carries `trashRetentionDays`. Set once by `definePreset` before the base pipelines are built. */
  mediaTrash?: boolean
  /** Whether the media replace pipeline is composed: media-default carries `replaceOriginals: true`. Set once by `definePreset` before the base pipelines are built. */
  mediaReplace?: boolean
  /** Whether the pipeline that removes metadata from stored originals is composed: media-default has `stripImageMetadata` on. Set once by `definePreset` before the base pipelines are built. */
  mediaStrip?: boolean
  /** Whether the `audit` feature records deletions and site-wide changes (`audit: { recordChanges: true }`); set once by `definePreset` before the base pipelines are built. */
  auditChanges?: boolean
  /** Whether the `audit` feature records a failed import or export with the account that started it (`audit: { recordTransferFailures: true }`); set once by `definePreset` before the features are built. */
  auditTransferFailures?: boolean
  /** Whether authn-multi carries `idleTimeoutSeconds`, which composes the `sessionTimes` pipeline. Set once by `definePreset` before the base pipelines are built. */
  idleSession?: boolean
  /** Whether the `references` feature is enabled; set once by `definePreset` before the features are built. */
  referencesIndexed?: boolean
  /** Whether the `links` feature is enabled; set once by `definePreset` before the features are built. */
  linksIndexed?: boolean
  /** Whether restore pipelines run `migrations.upgrade` after `revisions.restore`; set once by `definePreset` before the features are built. */
  migrateOnRestore?: boolean
  /** Whether the `replication` feature is enabled; set once by `definePreset` before the features are built. */
  replicationEnabled?: boolean
  /** Whether the `migrations` feature is enabled; set once by `definePreset` before the features are built. */
  migrationsEnabled?: boolean
  /** Whether the `revisions` feature is enabled; set once by `definePreset` before the features are built. */
  revisionsRecorded?: boolean
  /** The collections the revisions module keeps working copies for (`workingCopies` of its config); set once by `definePreset` before the features are built. */
  workingCopies?: readonly string[]
  /** Whether the `trash` feature is enabled, so deleting keeps the document and its revisions; set once by `definePreset` before the features are built. */
  trashEnabled?: boolean
  /** Whether the `workflow` feature is enabled; set once by `definePreset` before the features are built. */
  workflowEnabled?: boolean
  /** Whether the presence module allows peeking, which composes the reads behind the marks in lists; set once by `definePreset` before the features are built. */
  presenceInLists?: boolean
  /** Whether the `redirects` feature is enabled; set once by `definePreset` before the features are built. */
  redirectsEnabled?: boolean
  /** Whether the `delivery` feature is enabled; set once by `definePreset` before the features are built. */
  deliveryEnabled?: boolean
  /** Whether something in front of the server limits sign-ins, so `login` and `setupSecondFactor` run no rate-limit steps; set once by `definePreset` before the features are built. */
  unlimitedLogin?: boolean
  collections?: Record<string, CollectionModel>
  collectionsUi?: Record<string, CollectionPipelineUi>
  customFields?: CustomFieldTypes
  /** Per collection, the fields that hold HTML, a `body` with content blocks aside; their write pipelines sanitize them. */
  htmlFields?: Record<string, HtmlFields>
  modules?: readonly PresetModuleEntry[]
}

export function basePipelines(
  {
    exportDir,
    homeSlug,
    prefixPrimary,
    customFields,
    htmlFields,
    collectionsUi,
    mediaTrash,
    mediaReplace,
    mediaStrip,
    idleSession,
    auditChanges,
  }: PresetContext,
  collections: Record<string, CollectionModel>,
): Record<string, PresetEntry<PresetStep>[]> {
  const mounts = 'pages' in collections && mountedCollections(collections).length > 0
  const siteRules = pageRules(homeSlug, collections, collectionsUi)
  const checkBody = bodySteps('settings', collections.settings, collectionsUi?.settings)
  const routeHint: PresetStep[] = mounts ? [`site.route:pages?${siteRules}`] : []
  const pipelines: Record<string, PresetEntry<PresetStep>[]> = {
    login: ['authn.login', 'events.emit:auth.loggedIn'],
    logout: ['authn.requireUser', 'authn.logout', 'events.emit:auth.loggedOut'],
    me: ['authn.requireUser', 'authn.loadIdentity'],
    adminSchemaModel: ['authn.requireUser', 'content.describeModel', 'authz.describePipelineAccess'],
    changePassword: ['authn.requireUser', 'authn.changePassword', 'events.emit:user.passwordChanged'],
    confirmPassword: ['authn.requireUser', 'authn.confirmPassword'],
    listOwnSessions: ['authn.requireUser', 'authn.listSessions'],
    endOwnSession: ['authn.requireUser', 'authn.endSession'],
    endOtherSessions: ['authn.requireUser', 'authn.endOtherSessions'],
    listUsers: ['authn.requireUser', 'authz.require:users.manage', 'authn.listUsers'],
    listAssignableRoles: ['authn.requireUser', 'authz.require:users.manage', 'authz.listRoles'],
    createUser: [
      'authn.requireUser',
      'authz.require:users.manage',
      REQUIRE_RECENT_AUTH,
      'authz.validateRoles:roles',
      'authn.createUser',
      'events.emit:user.created',
    ],
    getUser: ['authn.requireUser', 'authz.require:users.manage', 'authn.getUser'],
    updateUser: [
      'authn.requireUser',
      'authz.require:users.manage',
      REQUIRE_RECENT_AUTH,
      'authz.validateRoles:roles',
      { atomic: ['authn.updateUser'] },
      auditChanges === true ? 'events.emit:user.updated?with=result' : 'events.emit:user.updated',
    ],
    deleteUser: [
      'authn.requireUser',
      'authz.require:users.manage',
      REQUIRE_RECENT_AUTH,
      { atomic: ['authn.deleteUser'] },
      'events.emit:user.deleted?with=result',
    ],
    setPassword: [
      'authn.requireUser',
      'authz.require:users.manage',
      REQUIRE_RECENT_AUTH,
      'authn.setPassword',
      'events.emit:user.passwordSet',
    ],
    deactivateUser: [
      'authn.requireUser',
      'authz.require:users.manage',
      REQUIRE_RECENT_AUTH,
      { atomic: ['authn.deactivateUser'] },
      'events.emit:user.deactivated',
    ],
    activateUser: [
      'authn.requireUser',
      'authz.require:users.manage',
      REQUIRE_RECENT_AUTH,
      'authn.activateUser',
      'events.emit:user.activated',
    ],
    cleanupSessions: ['authn.cleanupSessions'],
    [SETTINGS_PIPELINES.get]: [
      'authn.identifyUser',
      'authz.require:settings.read',
      'content.get:settings',
      `site.resolveLinks:settings?${linkRules(`home=${homeSlug}&status=published`, prefixPrimary)}`,
    ],
    [SETTINGS_PIPELINES.getAny]: singleEditorRead('settings'),
    [SETTINGS_PIPELINES.set]: mounts
      ? [
          'authn.requireUser',
          'authz.require:settings.write',
          'validate.check:settings.navigation',
          `validate.check:settings.${MOUNTS_FIELD}`,
          ...checkBody,
          ...htmlSanitizeSteps(htmlFields?.settings),
          ...customFieldChecks('settings', customFields?.settings, htmlFields?.settings),
          { atomic: ['content.set:settings', 'site.indexMounts'] },
          'site.announcePaths',
          'events.emit:settings.updated',
        ]
      : [
          'authn.requireUser',
          'authz.require:settings.write',
          'validate.check:settings.navigation',
          ...checkBody,
          ...htmlSanitizeSteps(htmlFields?.settings),
          ...customFieldChecks('settings', customFields?.settings, htmlFields?.settings),
          { atomic: ['content.set:settings'] },
          'events.emit:settings.updated',
        ],
    uploadMedia: ['authn.requireUser', 'authz.require:media.write', 'media.upload', 'events.emit:media.uploaded'],
    exportMedia: ['authn.requireUser', 'authz.require:media.manage', `media.export:${exportDir}`],
    listMediaFolders: ['authn.requireUser', 'authz.require:media.list', 'media.listFolders'],
    createMediaFolder: ['authn.requireUser', 'authz.require:media.write', 'media.createFolder'],
    renameMediaFolder: ['authn.requireUser', 'authz.require:media.write', 'media.renameFolder'],
    deleteMediaFolder: [
      'authn.requireUser',
      'authz.require:media.delete',
      'media.listFolderItems',
      'media.removeFolder',
      'events.emit:media.deleted',
    ],
    listMedia: ['authn.identifyUser', 'authz.require:media.read', 'media.list'],
    getMedia: ['authn.identifyUser', 'authz.require:media.read', 'media.get'],
    downloadMedia: ['authn.identifyUser', 'authz.require:media.read', 'media.download'],
    serveMediaFile: ['authn.identifyUser', 'authz.require:media.read', 'media.serve'],
    updateMedia: ['authn.requireUser', 'authz.require:media.write', 'media.update', 'events.emit:media.updated'],
    deleteMedia: ['authn.requireUser', 'authz.require:media.delete', 'media.remove', 'events.emit:media.deleted'],
    reconcileMedia: ['media.reconcile'],
    reconcileMediaReport: ['authn.requireUser', 'authz.require:media.manage', 'media.reconcile'],
    reconcileMediaDelete: ['authn.requireUser', 'authz.require:media.manage', 'media.reconcileDelete'],
    eventsDeliveryStatus: ['authn.requireUser', 'authz.require:system.manage', 'events.readDeliveryStatus'],
    probeDetails: ['authn.requireUser', 'authz.require:system.manage'],
    ...(mediaTrash === true ? mediaTrashPipelines() : {}),
    ...(mediaReplace === true ? mediaReplacePipelines() : {}),
    ...(mediaStrip === true ? mediaStripPipelines() : {}),
    ...(idleSession === true ? { [SESSION_TIMES_PIPELINE]: ['authn.requireUser', 'authn.loadSession'] } : {}),
  }

  if ('pages' in collections) {
    pipelines.resolvePage = [
      'authn.identifyUser',
      'authz.require:pages.read',
      ...routeHint,
      `site.resolve:pages?${siteRules}`,
      `site.resolveLinks:pages?${linkRules(siteRules, prefixPrimary)}`,
    ]
    Object.assign(
      pipelines,
      pathPipelines(collections.pages),
      mountedPipelines(collections, collectionsUi, prefixPrimary),
    )
  }

  return pipelines
}
