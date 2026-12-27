import type { Translate } from '../actions/types'

type ReasonedPreview = { path: string; reasonDetail?: { code: string; segment?: string; reservedPath?: string } | null }

/** Whether the code blames a page above the document instead of the path itself. */
export function isParentCode(code: string | undefined): code is 'parentWithoutSlug' | 'parentMissing' {
  return code === 'parentWithoutSlug' || code === 'parentMissing'
}

/** The sentence for a page above the document that has no slug in the language or is not stored; neither names the page, since a page above may be any ancestor. */
export function parentReasonText(t: Translate, code: 'parentWithoutSlug' | 'parentMissing'): string {
  return t(code === 'parentMissing' ? 'field.slug.reason.parentMissing' : 'field.slug.reason.parentWithoutSlug')
}

type TreeReason = {
  field: string
  reason?: string
  count?: number
  maxDepth?: number
  collection?: string
  cost?: number
  maxCascade?: number
}

/** Whether `reason` says a save would make the page tree invalid. */
export function isTreeReason(reason: string | undefined): boolean {
  return (
    reason !== undefined &&
    [
      'homeHasSubpages',
      'homeHoldsMount',
      'tooDeep',
      'homeHasNoChildren',
      'homeHasNoParent',
      'cascadeTooLarge',
    ].includes(reason)
  )
}

/** A record the person cannot edit where the sentence shows, as in the trash: `parent` is the title of its parent page, `null` when it cannot be read. */
export interface UneditableRecord {
  parent: string | null
}

/** The sentence for a page tree reason, `undefined` when the values it names are missing. */
export function treeReasonText(
  t: Translate,
  field: TreeReason,
  collectionLabel: (name: string) => string,
  record?: UneditableRecord,
): string | undefined {
  const { reason, count, maxDepth, collection, cost, maxCascade } = field
  const parent = (): string =>
    record?.parent ? t('trash.tree.namedParent', { title: record.parent }) : t('trash.tree.parent')
  switch (reason) {
    case 'cascadeTooLarge':
      return cost === undefined || maxCascade === undefined
        ? undefined
        : t('field.path.reason.cascadeTooLarge', { cost, maxCascade })
    case 'homeHasNoChildren':
      if (record === undefined) return t('field.parent.reason.homeHasNoChildren')
      return record.parent
        ? t('trash.tree.homeHasNoChildren', { parent: parent() })
        : t('trash.tree.homeHasNoChildrenUnnamed')
    case 'homeHasNoParent':
      return t(record === undefined ? 'field.parent.reason.homeHasNoParent' : 'trash.tree.homeHasNoParent')
    case 'homeHasSubpages':
      if (count === undefined) return undefined
      return count === 1
        ? t('field.slug.reason.homeHasSubpagesOne')
        : t('field.slug.reason.homeHasSubpagesMany', { count })
    case 'homeHoldsMount': {
      if (collection === undefined) return undefined
      return t(field.field === 'slug' ? 'field.slug.reason.homeHoldsMount' : 'field.mounts.homeHoldsMount', {
        collection: collectionLabel(collection),
      })
    }
    case 'tooDeep': {
      if (count === undefined || maxDepth === undefined) return undefined
      if (record !== undefined && maxDepth === 1) return t('trash.tree.oneLevel')
      const depth =
        maxDepth === 1 ? t('field.parent.reason.depthOne') : t('field.parent.reason.depthMany', { depth: maxDepth })
      const action =
        maxDepth === 1
          ? t('field.parent.reason.removeParent')
          : record === undefined
            ? t('field.parent.reason.chooseHigher')
            : t('trash.tree.changeParent', { parent: parent() })
      if (count === 0) return t('field.parent.reason.tooDeepSelf', { depth, action })
      return count === 1
        ? t('field.parent.reason.tooDeepOne', { depth, action })
        : t('field.parent.reason.tooDeepMany', { depth, count, action })
    }
    default:
      return undefined
  }
}

/**
 * The admin-language sentence for why `site-default`'s path preview says a path is not served, from the preview's
 * `reasonDetail` code and the values it carries; a code this admin does not know reads as an address that cannot be used.
 */
export function pathReasonText(t: Translate, preview: ReasonedPreview | null | undefined): string {
  const detail = preview?.reasonDetail
  if (detail === null || detail === undefined) return t('field.slug.reason.unknown')
  if (isParentCode(detail.code)) return parentReasonText(t, detail.code)
  switch (detail.code) {
    case 'locale':
      return detail.segment === undefined
        ? t('field.slug.reason.unknown')
        : t('field.slug.reason.locale', { slug: detail.segment })
    case 'reserved':
      return detail.reservedPath === undefined || preview?.path === ''
        ? t('field.slug.reason.unknown')
        : t('field.slug.reason.reserved', { path: preview?.path ?? '', reserved: detail.reservedPath })
    case 'taken':
      return t('field.slug.reason.taken')
    default:
      return t('field.slug.reason.unknown')
  }
}
