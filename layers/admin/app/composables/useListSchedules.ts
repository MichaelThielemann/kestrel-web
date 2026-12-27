import type { AdminCollection } from '#kestrel-admin/types/kestrel'
import { routeFrom } from '../utils/capabilities'
import { transitionLabel, type WorkflowStatus } from '../utils/workflow-transitions'
import { useActionDeps } from './useActionDeps'
import { useAdminFormat } from './useAdminFormat'
import { useSchema } from './useSchema'
import { useT } from './useT'

const CONCURRENCY = 4
const MAX_ROWS = 100

interface Marker {
  text: string
  missed: boolean
}

/**
 * The planned steps of the listed entries: one status read per entry, a few at a time, for a collection whose
 * workflow can plan steps and when the caller may plan or cancel one. The text is the marker shown in the row.
 */
export function useListSchedules(name: () => string, ids: () => readonly string[], locale: () => string | undefined) {
  const deps = useActionDeps()
  const { t, lang } = useT()
  const { formatMoment } = useAdminFormat()
  const { schema } = useSchema()
  const collection = computed(() => schema.value?.collections.find((entry) => entry.name === name()))
  const markers = shallowRef<Record<string, Marker | undefined>>({})
  let generation = 0

  const active = computed(() => {
    const def = collection.value
    return (
      def?.workflowStatus !== undefined &&
      (def.transitions ?? []).some(
        (transition) => transition.schedule !== undefined || transition.unschedule !== undefined,
      )
    )
  })

  function markerOf(def: AdminCollection, status: WorkflowStatus): Marker | undefined {
    const next = [...status.schedules].sort((a, b) => a.at - b.at)[0]
    if (next === undefined) return undefined
    const action = transitionLabel(def, next.transition, t, lang.value)
    const when = formatMoment(next.at)
    return next.state === 'missed'
      ? { text: t('workflow.listMissed', { action, when }), missed: true }
      : { text: t('workflow.scheduled', { action, when }), missed: false }
  }

  async function readAll(def: AdminCollection, wanted: string[], mine: number): Promise<void> {
    const capability = def.workflowStatus
    if (capability === undefined) return
    const queue = [...wanted]
    const worker = async (): Promise<void> => {
      for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
        try {
          const status = await deps.api<WorkflowStatus>(routeFrom(capability, { id }), {
            query: { locale: locale() ?? '' },
            background: true,
          })
          if (mine !== generation) return
          markers.value = { ...markers.value, [id]: markerOf(def, status) }
        } catch {
          continue
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, wanted.length) }, worker))
  }

  watch(
    [active, () => ids().join('\n'), locale],
    () => {
      const def = collection.value
      if (!active.value || def === undefined) {
        markers.value = {}
        return
      }
      const mine = ++generation
      markers.value = {}
      const wanted = ids().slice(0, MAX_ROWS)
      void readAll(def, wanted, mine)
    },
    { immediate: true },
  )

  return { markers }
}
