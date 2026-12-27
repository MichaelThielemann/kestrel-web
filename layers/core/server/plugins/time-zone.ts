import fieldTypes from '#kestrel/field-types'
import { siteZoneBlockFields } from '#kestrel/zone-fields'
import collectionsUi from '~~/shared/collections-ui'
import { contentTypes } from '~~/shared/model'
import { siteZoneCollectionFields } from '../../field-types'
import { isKnownTimeZone, timeZoneSetting } from '../../time-zone'

export default defineNitroPlugin(() => {
  const value = useRuntimeConfig().public.kestrelTimeZone
  const name = timeZoneSetting(value)
  if (name === '') {
    const fields = [
      ...siteZoneCollectionFields(contentTypes, fieldTypes, collectionsUi),
      ...siteZoneBlockFields.map((field) => `block ${field}`),
    ]
    if (fields.length === 0) return
    throw new Error(
      `time zone: public.kestrelTimeZone (NUXT_PUBLIC_KESTREL_TIME_ZONE) must name the site time zone, an IANA name such as "Europe/Berlin", because these fields read and write dates in it: ${fields.join(', ')}`,
    )
  }
  if (isKnownTimeZone(name)) return
  throw new Error(
    `time zone: public.kestrelTimeZone (NUXT_PUBLIC_KESTREL_TIME_ZONE) must be an IANA time zone name such as "Europe/Berlin", got ${JSON.stringify(value)}`,
  )
})
