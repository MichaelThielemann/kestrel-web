import { computed } from 'vue'
import {
  besideFailedRead,
  deliveredOnline,
  givenUpLamp,
  knownFailure,
  retryingLamp,
  unreadLamp,
  withdrawalLamp,
  type DeliveryLamp,
  type LiveTone,
} from '../utils/delivery-lamp'
import { isRetrying } from '../utils/delivery-retry'
import { overdueText } from '../actions/steps/delivery'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useRenderRights } from './useRenderRights'
import { offersRender, type FailedBlockName, type RepairStep } from '../utils/render-failure'
import { withheldStatus } from '../utils/withheld-messages'
import type { EditedDelivery } from '../utils/kept-address'
import type { DeliveryEntry } from '#kestrel-admin/types/api'
import type { Workflow } from '#kestrel-admin/types/kestrel'
import { useT } from '#kestrel-admin/composables/useT'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import type { IconName } from '../utils/icons'
import type { ApiError } from '#kestrel-core/app/utils/api-error'
import { noticeIcon } from '../utils/notice-icon'

/** What the delivery status of a page is read from. */
export interface DeliveryLampSource {
  workflow?: Workflow
  status?: string
  deliveryEnabled?: boolean
  delivery?: EditedDelivery[] | null
  deliveryLoading?: boolean
  /** Why the last read of the delivery status failed; `null` once it was answered. */
  deliveryFailure?: ApiError | null
  redirected?: string | null
  deliveryWait?: 'pending' | 'overdue' | 'retrying' | null
  locale?: string
  collection?: string
  recordId?: string
  repairStep?: RepairStep
  blockName?: FailedBlockName
  savedAt?: number | null
}

const UNWORDED_ICONS: Partial<Record<LiveTone, IconName>> = { blue: 'eye-off', neutral: 'clock' }
const TONE_ICONS: Partial<Record<LiveTone, IconName>> = { green: noticeIcon.success, red: noticeIcon.error }

/**
 * Whether the edited locale of a page is delivered: `live` is the whole state, `lamp` only what the stored status of
 * the entry does not already say, `null` while the status is loading or agrees with it.
 */
export function useDeliveryLamp(source: () => DeliveryLampSource) {
  const { t } = useT()
  const capabilities = useCapabilities()
  const { formatDateTime } = useAdminFormat()

  const entry = computed<EditedDelivery | null>(
    () => source().delivery?.find((d) => d.locale === source().locale) ?? null,
  )
  const online = computed(() => deliveredOnline(entry.value))

  const rights = useRenderRights(() => ({
    collection: source().collection,
    id: source().recordId,
    step: source().repairStep ?? 'save',
  }))
  const known = (delivered: DeliveryEntry) => knownFailure(t, delivered, rights.value, source().blockName)

  function withdrawalFailed(delivered: DeliveryEntry): boolean {
    const { workflow, status, savedAt } = source()
    if (workflow === undefined || status === undefined || status === workflow.live) return false
    if (delivered.state === 'draft' || delivered.state === 'withheld' || !delivered.path) return false
    return (
      delivered.stale &&
      delivered.staleError !== null &&
      (savedAt ?? null) !== null &&
      (delivered.staleSince ?? 0) >= (savedAt ?? 0)
    )
  }

  const publishedAtLabel = computed(() => {
    const delivered = entry.value
    if (!delivered?.publishedAt) return ''
    const d = new Date(delivered.publishedAt)
    if (Number.isNaN(d.getTime())) return ''
    return t('editorStatus.live.updatedAt', { time: formatDateTime(d.getTime()) })
  })

  function readLamp(): DeliveryLamp | null {
    const { workflow, status, redirected, deliveryLoading, delivery } = source()
    const delivered = entry.value
    if (!delivered) {
      if (deliveryLoading)
        return { tone: 'neutral', word: t('editorStatus.word.loading'), detail: t('editorStatus.delivery.checking') }
      if (!delivery) return null
      return workflow !== undefined && status === workflow.live
        ? { tone: 'neutral', word: t('editorStatus.word.waiting'), detail: t('editorStatus.delivery.firstPending') }
        : { tone: 'blue', word: t('editorStatus.word.notLive'), detail: t('editorStatus.live.draft') }
    }
    if (withdrawalFailed(delivered)) return withdrawalLamp(t, delivered, rights.value)
    if (!(delivered.state !== 'draft' && redirected) && isRetrying(delivered))
      return retryingLamp(t, delivered, known(delivered), rights.value)
    if (delivered.withheld !== null && delivered.state === 'withheld') {
      const waiting = delivered.stale && !delivered.staleFailed
      const { failure } = known(delivered)
      return {
        tone: 'amber',
        ...(waiting ? {} : { icon: noticeIcon.warning }),
        ...withheldStatus(t, delivered, delivered.withheld),
        retry: offersRender(delivered, rights.value.retry),
        ...(failure === undefined ? {} : { failure }),
      }
    }
    if (delivered.state !== 'draft' && redirected)
      return {
        tone: 'amber',
        word: t('editorStatus.word.redirected'),
        icon: noticeIcon.warning,
        detail: t('editorStatus.live.redirected', { path: redirected }),
      }
    if ((delivered.state !== 'draft' && delivered.staleFailed) || delivered.state === 'error')
      return givenUpLamp(t, delivered, known(delivered), rights.value)
    if (delivered.state === 'draft')
      return { tone: 'blue', word: t('editorStatus.word.notLive'), detail: t('editorStatus.live.draft') }
    if (delivered.stale)
      return { tone: 'amber', word: t('editorStatus.word.waiting'), detail: t('editorStatus.delivery.stale') }
    return {
      tone: 'green',
      word: t('editorStatus.word.live'),
      detail: delivered.path
        ? t('editorStatus.live.livePath', { path: delivered.path })
        : t('editorStatus.live.liveLocal'),
      when: publishedAtLabel.value,
    }
  }

  const live = computed<DeliveryLamp | null>(() => {
    const { deliveryEnabled, deliveryWait, deliveryLoading, deliveryFailure } = source()
    if (deliveryEnabled !== true) return null
    if (deliveryWait === 'pending')
      return { tone: 'amber', word: t('editorStatus.word.waiting'), detail: t('editorStatus.delivery.pending') }
    if (deliveryFailure) {
      const checking = deliveryLoading === true
      const read = readLamp()
      return read?.tone === 'red'
        ? besideFailedRead(t, read, deliveryFailure, checking)
        : unreadLamp(t, deliveryFailure, checking)
    }
    if (deliveryWait === 'overdue')
      return {
        tone: 'amber',
        word: t('editorStatus.word.waiting'),
        icon: noticeIcon.warning,
        detail: overdueText(t, capabilities.has('eventsDeliveryStatus')),
      }
    return readLamp()
  })

  const unread = computed(() => source().deliveryEnabled === true && !!source().deliveryFailure)
  const loading = computed(
    () => entry.value === null && source().deliveryLoading === true && !source().deliveryWait && !unread.value,
  )

  const lamp = computed<DeliveryLamp | null>(() => {
    const state = live.value
    const { workflow, status } = source()
    if (state === null || loading.value) return null
    if (workflow === undefined || status === undefined || status === '') return state
    return state.tone === (status === workflow.live ? 'green' : 'blue') ? null : state
  })

  const icon = computed<IconName | undefined>(() =>
    lamp.value === null ? undefined : (lamp.value.icon ?? TONE_ICONS[lamp.value.tone]),
  )
  const unwordedIcon = computed<IconName | undefined>(() =>
    lamp.value === null ? undefined : (icon.value ?? UNWORDED_ICONS[lamp.value.tone]),
  )
  const failed = computed(() => live.value?.tone === 'red' || entry.value?.staleFailed === true)

  return { live, lamp, icon, unwordedIcon, online, loading, unread, failed }
}
