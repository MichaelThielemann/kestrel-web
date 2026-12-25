import type { CatalogKey } from '../i18n/define'

/** The catalog keys of a reason: what failed and why, the fix anybody can take, and the one that takes `system.manage`. */
export interface ServerReasonKeys {
  cause: CatalogKey
  fix?: CatalogKey
  adminFix?: CatalogKey
  /** The cause that names what the answer states under `param`. */
  named?: { param: 'field' | 'path', cause: CatalogKey }
}

const REASONS = {
  server: {
    'body-budget': { cause: 'reason.server.body-budget', fix: 'reason.server.body-budget.fix' },
  },
  replication: {
    'wal-index-missing': { cause: 'reason.replication.wal-index-missing', adminFix: 'reason.replication.wal-index-missing.adminFix' },
    'wal-index-invalid': { cause: 'reason.replication.wal-index-invalid', adminFix: 'reason.replication.wal-index-invalid.adminFix' },
    'restored-image-damaged': { cause: 'reason.replication.restored-image-damaged', adminFix: 'reason.replication.restored-image-damaged.adminFix' },
  },
  delivery: {
    'render-timeout': { cause: 'reason.delivery.render-timeout', fix: 'reason.delivery.render-timeout.fix', adminFix: 'reason.delivery.render-timeout.adminFix' },
    'render-failed': { cause: 'reason.delivery.render-failed', adminFix: 'reason.delivery.render-failed.adminFix' },
    'render-unavailable': { cause: 'reason.delivery.render-unavailable', fix: 'reason.delivery.render-unavailable.fix' },
    'render-threw': { cause: 'reason.delivery.render-threw', adminFix: 'reason.delivery.render-threw.adminFix' },
    'formats-disagree': { cause: 'reason.delivery.formats-disagree', adminFix: 'reason.delivery.formats-disagree.adminFix' },
    'asset-reserved': { cause: 'reason.delivery.asset-reserved', adminFix: 'reason.delivery.asset-reserved.adminFix' },
    'asset-invalid': { cause: 'reason.delivery.asset-invalid', adminFix: 'reason.delivery.asset-invalid.adminFix' },
    reserved: { cause: 'reason.delivery.reserved', fix: 'reason.delivery.reserved.fix' },
    'no-path': { cause: 'reason.delivery.no-path', fix: 'reason.delivery.no-path.fix' },
  },
  media: {
    'metadata-format': { cause: 'reason.media.metadata-format', fix: 'reason.media.metadata-format.fix' },
    'metadata-unreadable': { cause: 'reason.media.metadata-unreadable', fix: 'reason.media.metadata-unreadable.fix' },
    'too-many-pixels': { cause: 'reason.media.too-many-pixels', fix: 'reason.media.too-many-pixels.fix' },
    'type-mismatch': { cause: 'reason.media.type-mismatch', fix: 'reason.media.type-mismatch.fix' },
    'replace-disabled': { cause: 'reason.media.replace-disabled', adminFix: 'reason.media.replace-disabled.adminFix' },
    'replace-in-progress': { cause: 'reason.media.replace-in-progress', fix: 'reason.media.replace-in-progress.fix' },
    'strip-disabled': { cause: 'reason.media.strip-disabled', adminFix: 'reason.media.strip-disabled.adminFix' },
    stale: { cause: 'reason.media.stale', fix: 'reason.media.stale.fix' },
    missing: { cause: 'reason.media.missing', fix: 'reason.media.missing.fix' },
    unreadable: { cause: 'reason.media.unreadable', fix: 'reason.media.unreadable.fix' },
    'copy-write': { cause: 'reason.media.copy-write', fix: 'reason.media.copy-write.fix' },
    exists: { cause: 'reason.media.exists', fix: 'reason.media.exists.fix' },
    'into-itself': { cause: 'reason.media.into-itself', fix: 'reason.media.into-itself.fix' },
    'not-empty': { cause: 'reason.media.not-empty', fix: 'reason.media.not-empty.fix' },
    unknown: { cause: 'reason.media.unknown' },
  },
  transfer: {
    archive: { cause: 'transfer.refused.archive' },
    format: { cause: 'transfer.refused.format' },
    'format-version': { cause: 'transfer.refused.format-version' },
    'invalid-entry': { cause: 'transfer.refused.invalid-entry' },
    'duplicate-id': { cause: 'transfer.refused.duplicate-id' },
    checksum: { cause: 'transfer.refused.checksum' },
    limit: { cause: 'transfer.refused.limit', fix: 'transfer.refused.limit.fix' },
    unsupported: { cause: 'transfer.refused.unsupported' },
    phase: { cause: 'reason.transfer.phase', fix: 'reason.transfer.phase.fix' },
    order: { cause: 'reason.transfer.order', fix: 'reason.transfer.order.fix' },
    size: { cause: 'reason.transfer.size', fix: 'reason.transfer.size.fix' },
    'too-many-uploads': { cause: 'reason.transfer.too-many-uploads', fix: 'reason.transfer.too-many-uploads.fix' },
    'export-running': { cause: 'reason.transfer.export-running', fix: 'reason.transfer.export-running.fix' },
    'part-missing': { cause: 'reason.transfer.part-missing', fix: 'reason.transfer.part-missing.fix' },
    'file-missing': { cause: 'reason.transfer.file-missing', fix: 'reason.transfer.file-missing.fix' },
    creator: { cause: 'reason.transfer.creator' },
    stop: { cause: 'reason.transfer.stop', fix: 'reason.transfer.stop.fix' },
    'none-failed': { cause: 'reason.transfer.none-failed', fix: 'reason.transfer.none-failed.fix' },
    'omit-hidden-blocks': { cause: 'reason.transfer.omit-hidden-blocks', fix: 'reason.transfer.omit-hidden-blocks.fix' },
    'remove-hidden-blocks': { cause: 'reason.transfer.remove-hidden-blocks', fix: 'reason.transfer.remove-hidden-blocks.fix' },
    unknown: { cause: 'reason.transfer.unknown' },
  },
  authn: {
    exists: { cause: 'reason.authn.exists', fix: 'reason.authn.exists.fix' },
    username: { cause: 'reason.authn.username', fix: 'reason.authn.username.fix' },
    unknown: { cause: 'reason.authn.unknown' },
  },
  authz: {
    'unreadable-field': { cause: 'reason.authz.unreadable-field', fix: 'reason.authz.unreadable-field.fix' },
    unknown: { cause: 'reason.authz.unknown' },
  },
  content: {
    incomplete: { cause: 'reason.content.incomplete', fix: 'reason.content.incomplete.fix' },
    exists: { cause: 'reason.content.exists' },
    stale: { cause: 'reason.content.stale' },
    unique: { cause: 'reason.content.unique', named: { param: 'field', cause: 'reason.content.unique.named' }, fix: 'reason.content.unique.fix' },
    path: { cause: 'reason.content.path' },
    conflict: { cause: 'reason.content.conflict' },
    confirm: { cause: 'reason.content.confirm' },
    lastTranslation: { cause: 'reason.content.lastTranslation' },
    'invalid-filter-value': { cause: 'reason.content.invalid-filter-value', named: { param: 'field', cause: 'reason.content.invalid-filter-value.named' }, fix: 'reason.content.invalid-filter-value.fix' },
    'unsupported-filter-operator': { cause: 'reason.content.unsupported-filter-operator', named: { param: 'field', cause: 'reason.content.unsupported-filter-operator.named' }, fix: 'reason.content.unsupported-filter-operator.fix' },
    'conflicting-filter-operators': { cause: 'reason.content.conflicting-filter-operators', named: { param: 'field', cause: 'reason.content.conflicting-filter-operators.named' }, fix: 'reason.content.conflicting-filter-operators.fix' },
    unknown: { cause: 'reason.content.unknown' },
  },
  storage: {
    'storage-access-denied': { cause: 'reason.storage.storage-access-denied', adminFix: 'reason.storage.storage-access-denied.adminFix' },
    'storage-credentials-rejected': { cause: 'reason.storage.storage-credentials-rejected', adminFix: 'reason.storage.storage-credentials-rejected.adminFix' },
    'storage-credentials-expired': { cause: 'reason.storage.storage-credentials-expired', adminFix: 'reason.storage.storage-credentials-expired.adminFix' },
    'storage-full': { cause: 'reason.storage.storage-full', adminFix: 'reason.storage.storage-full.adminFix' },
    'storage-read-only': { cause: 'reason.storage.storage-read-only', adminFix: 'reason.storage.storage-read-only.adminFix' },
    'storage-unreachable': { cause: 'reason.storage.storage-unreachable', adminFix: 'reason.storage.storage-unreachable.adminFix' },
    'storage-missing': { cause: 'reason.storage.storage-missing', adminFix: 'reason.storage.storage-missing.adminFix' },
    'storage-misconfigured': { cause: 'reason.storage.storage-misconfigured', adminFix: 'reason.storage.storage-misconfigured.adminFix' },
    'storage-unsupported': { cause: 'reason.storage.storage-unsupported', adminFix: 'reason.storage.storage-unsupported.adminFix' },
    'storage-busy': { cause: 'reason.storage.storage-busy', fix: 'reason.storage.storage-busy.fix' },
    'storage-io-failed': { cause: 'reason.storage.storage-io-failed', adminFix: 'reason.storage.storage-io-failed.adminFix' },
    'storage-damaged': { cause: 'reason.storage.storage-damaged', adminFix: 'reason.storage.storage-damaged.adminFix' },
    'storage-unknown': { cause: 'reason.storage.storage-unknown' },
  },
  revisions: {
    stale: { cause: 'reason.revisions.stale' },
    tooLarge: { cause: 'reason.revisions.tooLarge', fix: 'reason.revisions.tooLarge.fix', adminFix: 'reason.revisions.tooLarge.adminFix' },
    sameActor: { cause: 'reason.revisions.sameActor', fix: 'reason.revisions.sameActor.fix' },
    workingCopy: { cause: 'reason.revisions.workingCopy', fix: 'reason.revisions.workingCopy.fix' },
    unknown: { cause: 'reason.revisions.unknown' },
  },
  site: {
    taken: { cause: 'reason.site.taken', named: { param: 'path', cause: 'reason.site.taken.named' }, fix: 'reason.site.taken.fix' },
    reserved: { cause: 'reason.site.reserved', named: { param: 'path', cause: 'reason.site.reserved.named' }, fix: 'reason.site.reserved.fix' },
    locale: { cause: 'reason.site.locale', fix: 'reason.site.locale.fix' },
    'claimed-concurrently': { cause: 'reason.site.claimed-concurrently', fix: 'reason.site.claimed-concurrently.fix' },
    ownParent: { cause: 'reason.site.ownParent', fix: 'reason.site.ownParent.fix' },
    parentMissing: { cause: 'reason.site.parentMissing', fix: 'reason.site.parentMissing.fix' },
    homeHasNoChildren: { cause: 'reason.site.homeHasNoChildren', fix: 'reason.site.homeHasNoChildren.fix' },
    homeHasNoParent: { cause: 'reason.site.homeHasNoParent', fix: 'reason.site.homeHasNoParent.fix' },
    homeHasSubpages: { cause: 'reason.site.homeHasSubpages', fix: 'reason.site.homeHasSubpages.fix' },
    cycle: { cause: 'reason.site.cycle', fix: 'reason.site.cycle.fix' },
    tooDeep: { cause: 'reason.site.tooDeep', fix: 'reason.site.tooDeep.fix', adminFix: 'reason.site.tooDeep.adminFix' },
    parentWithoutSlug: { cause: 'reason.site.parentWithoutSlug', fix: 'reason.site.parentWithoutSlug.fix' },
    publishedBelowLosePath: { cause: 'reason.site.publishedBelowLosePath', fix: 'reason.site.publishedBelowLosePath.fix' },
    cascadeTooLarge: { cause: 'reason.site.cascadeTooLarge', adminFix: 'reason.site.cascadeTooLarge.adminFix' },
    ownSlugMissing: { cause: 'reason.site.ownSlugMissing', fix: 'reason.site.ownSlugMissing.fix' },
    translationIncomplete: { cause: 'reason.site.translationIncomplete', fix: 'reason.site.translationIncomplete.fix' },
    translationFieldsEmpty: { cause: 'reason.site.translationFieldsEmpty', fix: 'reason.site.translationFieldsEmpty.fix' },
    incomplete: { cause: 'reason.site.incomplete', fix: 'reason.site.incomplete.fix' },
    notMountable: { cause: 'reason.site.notMountable' },
    mountNotAPageId: { cause: 'reason.site.mountNotAPageId', fix: 'reason.site.mountNotAPageId.fix' },
    mountTargetMissing: { cause: 'reason.site.mountTargetMissing', fix: 'reason.site.mountTargetMissing.fix' },
    homeHoldsMount: { cause: 'reason.site.homeHoldsMount', fix: 'reason.site.homeHoldsMount.fix' },
    mountTaken: { cause: 'reason.site.mountTaken', fix: 'reason.site.mountTaken.fix' },
    child: { cause: 'reason.site.child', fix: 'reason.site.child.fix' },
    mount: { cause: 'reason.site.mount', fix: 'reason.site.mount.fix' },
    unknown: { cause: 'reason.site.unknown' },
  },
  workflow: {
    blocked: { cause: 'reason.workflow.blocked' },
    comment: { cause: 'reason.workflow.comment', fix: 'reason.workflow.comment.fix' },
    stale: { cause: 'reason.workflow.stale' },
    state: { cause: 'reason.workflow.state' },
    live: { cause: 'reason.workflow.live', fix: 'reason.workflow.live.fix' },
    locked: { cause: 'reason.workflow.locked', fix: 'reason.workflow.locked.fix' },
    'transition-required': { cause: 'reason.workflow.transition-required' },
    'no-workflow': { cause: 'reason.workflow.no-workflow' },
    'unknown-locale': { cause: 'reason.workflow.unknown-locale' },
    unknown: { cause: 'reason.workflow.unknown' },
  },
} as const satisfies Record<string, Record<string, ServerReasonKeys>>

export type ReasonArea = keyof typeof REASONS

/** The catalog keys for `details.reason` of a module; a reason this admin does not know reads as `reason.unrecognised`, which takes `{reason}`. */
export function serverReasonKeys(area: ReasonArea, reason: string): ServerReasonKeys {
  const known: Readonly<Record<string, ServerReasonKeys>> = REASONS[area]
  return (Object.hasOwn(known, reason) ? known[reason] : undefined) ?? { cause: 'reason.unrecognised' }
}
