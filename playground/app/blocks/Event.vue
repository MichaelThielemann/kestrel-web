<script setup lang="ts">
const props = defineProps({
  heading: textField({ required: true, label: { en: 'Heading', de: 'Überschrift' } }),
  starts: datetimeField({ zoneField: 'zone', label: { en: 'Starts', de: 'Beginn' } }),
  zone: timeZoneField({ label: { en: 'Time zone', de: 'Zeitzone' } }),
  doors: timeField({ step: 15, label: { en: 'Doors open', de: 'Einlass' } }),
  period: dateRangeField({ required: true, label: { en: 'Period', de: 'Zeitraum' } }),
  days: dateRangeField({
    mode: 'date',
    label: { en: 'Opening days', de: 'Öffnungstage' },
    fromLabel: { en: 'Opens', de: 'Öffnet' },
    toLabel: { en: 'Closes', de: 'Schließt' },
  }),
  hours: dateRangeField({ mode: 'time', label: { en: 'Opening hours', de: 'Öffnungszeiten' } }),
})
defineBlock({ label: { en: 'Event', de: 'Termin' }, icon: 'calendar' })

const locale = useSiteLocale()
const startsText = computed(() =>
  formatFieldDate(props.starts, locale.value, 'datetime', undefined, props.zone ?? undefined),
)
const doorsText = computed(() => formatFieldTime(props.doors, locale.value))
const periodText = computed(() => formatFieldDateRange(props.period, locale.value))
const daysText = computed(() => formatFieldDateRange(props.days, locale.value, 'date'))
const hoursText = computed(() => formatFieldDateRange(props.hours, locale.value, 'time'))
</script>

<template>
  <section class="block-event">
    <h2 class="block-event__heading">{{ heading }}</h2>
    <p v-if="startsText" class="block-event__days">{{ startsText }}</p>
    <p v-if="doorsText" class="block-event__days">{{ doorsText }}</p>
    <p v-if="periodText" class="block-event__period">{{ periodText }}</p>
    <p v-if="daysText" class="block-event__days">{{ daysText }}</p>
    <p v-if="hoursText" class="block-event__days">{{ hoursText }}</p>
  </section>
</template>

<style lang="scss">
.block-event {
  padding: var(--space-4) var(--space-6);

  &__heading {
    margin: 0;
  }
  &__period,
  &__days {
    margin: var(--space-2) 0 0;
    color: var(--color-text-muted);
  }
}
</style>
