import { defineAsyncComponent, type Component } from 'vue'
import type { FieldType } from '#kestrel-admin/types/kestrel'
import { resolveFieldComponent } from '../field-registry'
import FieldText from '../../components/field/Text.vue'
import FieldNumber from '../../components/field/Number.vue'
import FieldBoolean from '../../components/field/Boolean.vue'
import FieldJson from '../../components/field/Json.vue'
import FieldChoice from '../../components/field/Choice.vue'
import FieldRelation from '../../components/field/Relation.vue'
import FieldLink from '../../components/field/Link.vue'
import FieldSlug from '../../components/field/Slug.vue'
import FieldMedia from '../../components/field/Media.vue'
import FieldTime from '../../components/field/Time.vue'
import FieldTimeZone from '../../components/field/TimeZone.vue'

/** The editing component of each field type the admin has one for, besides those a website registers. */
export const builtinFieldComponents: Partial<Record<FieldType, Component>> = {
  text: FieldText,
  slug: FieldSlug,
  number: FieldNumber,
  boolean: FieldBoolean,
  json: FieldJson,
  choice: FieldChoice,
  relation: FieldRelation,
  link: FieldLink,
  media: FieldMedia,
  time: FieldTime,
  timeZone: FieldTimeZone,

  datetime: defineAsyncComponent(() => import('../../components/field/Datetime.vue')),
  dateRange: defineAsyncComponent(() => import('../../components/field/DateRange.vue')),
  richtext: defineAsyncComponent(() => import('../../components/field/Richtext.vue')),

  repeater: defineAsyncComponent(() => import('../../components/field/Repeater.vue')),
  mounts: defineAsyncComponent(() => import('../../components/field/Mounts.vue')),
}

export const fieldComponentFor = (type: FieldType): Component | undefined =>
  resolveFieldComponent(type) ?? builtinFieldComponents[type]
