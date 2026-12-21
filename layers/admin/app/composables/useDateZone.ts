import { computed, type ComputedRef } from 'vue'
import { siteTimeZone } from '#kestrel-core/app/utils/field-date'
import type { FieldZone } from '../utils/field-component'
import { isKnownZone } from '../utils/time-zones'
import { dateZoneName } from '../utils/kestrel/zone-field'

export interface DateZone {
  /** Whether the date field takes its zone from a `zoneField`, so that it draws its own zone control. */
  own: ComputedRef<boolean>
  /** The zone dates are entered and shown in: the field's zone when it is known here, else the site time zone, else UTC. */
  name: ComputedRef<string>
  /** Whether no zone is known to enter dates in: the zone is the site's and the site has none this runtime knows, or a required zone is not chosen yet. */
  blocked: ComputedRef<boolean>
  /** Whether the blocked state is that a required zone is not chosen yet. */
  needsChoice: ComputedRef<boolean>
  /** The stored zone of the field when this runtime does not know it; dates then use the site time zone. */
  unknown: ComputedRef<string | null>
  /** The site time zone's name, `null` when the site has none this runtime knows. */
  site: string | null
}

/** The zone a date field is entered and shown in, from the `zoneField` sibling the layout hands it. */
export function useDateZone(zone: () => FieldZone | undefined): DateZone {
  const site = siteTimeZone()
  const siteName = site.state === 'set' ? site.name : null
  const stored = computed(() => zone()?.value ?? null)
  const known = computed(() => (stored.value !== null && isKnownZone(stored.value) ? stored.value : null))
  const usable = computed(() => dateZoneName(stored.value, zone()?.required === true, siteName))
  const needsChoice = computed(() => zone()?.required === true && stored.value === null)
  return {
    own: computed(() => zone() !== undefined),
    name: computed(() => usable.value ?? 'UTC'),
    blocked: computed(() => usable.value === null),
    needsChoice,
    unknown: computed(() => (stored.value !== null && known.value === null ? stored.value : null)),
    site: siteName,
  }
}
