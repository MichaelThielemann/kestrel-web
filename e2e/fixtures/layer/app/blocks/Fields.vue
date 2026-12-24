<script setup lang="ts">
defineProps({
  text: textField({ label: { en: 'Text', de: 'Text' }, maxLength: 80, hint: { en: 'One line.', de: 'Eine Zeile.' } }),
  lines: textField({ label: { en: 'Several lines', de: 'Mehrere Zeilen' }, multiline: true }),
  prose: richtextField({ label: { en: 'Rich text', de: 'Formatierter Text' } }),
  slug: slugField({ label: { en: 'Address part', de: 'Adressteil' }, from: 'text', prefix: '/' }),
  count: numberField({ label: { en: 'Number', de: 'Zahl' }, min: 0, max: 100 }),
  size: numberField({ label: { en: 'Size', de: 'Größe' }, units: ['px', 'rem', '%'] }),
  active: booleanField({ label: { en: 'Active', de: 'Aktiv' } }),
  starts: datetimeField({ label: { en: 'Date and time', de: 'Datum und Zeit' }, zoneField: 'zone' }),
  day: datetimeField({ label: { en: 'Day', de: 'Tag' }, precision: 'date' }),
  zone: timeZoneField({ label: { en: 'Time zone', de: 'Zeitzone' } }),
  doors: timeField({ label: { en: 'Time', de: 'Uhrzeit' }, step: 15 }),
  period: dateRangeField({ label: { en: 'Period', de: 'Zeitraum' } }),
  days: dateRangeField({ label: { en: 'Days', de: 'Tage' }, mode: 'date' }),
  hours: dateRangeField({ label: { en: 'Hours', de: 'Stunden' }, mode: 'time' }),
  align: choiceField({ label: { en: 'Alignment', de: 'Ausrichtung' }, choices: [{ value: 'left', label: { en: 'Left', de: 'Links' } }, { value: 'right', label: { en: 'Right', de: 'Rechts' } }], display: 'buttons' }),
  tone: choiceField({ label: { en: 'Tone', de: 'Tonart' }, choices: [{ value: 'calm', label: { en: 'Calm', de: 'Ruhig' } }, { value: 'loud', label: { en: 'Loud', de: 'Laut' } }], display: 'select' }),
  share: choiceField({ label: { en: 'Share', de: 'Teilen' }, multiple: true, sortable: true, choices: [{ value: 'mail', label: { en: 'Email', de: 'E-Mail' } }, { value: 'print', label: { en: 'Print', de: 'Drucken' } }] }),
  target: linkField({ label: { en: 'Link', de: 'Link' } }),
  picture: mediaField({ label: { en: 'Image', de: 'Bild' }, accept: 'image' }),
  pictures: mediaField({ label: { en: 'Images', de: 'Bilder' }, accept: 'image', multiple: true }),
  page: relationField({ label: { en: 'Page', de: 'Seite' }, collection: 'pages' }),
  pages: relationField({ label: { en: 'Pages', de: 'Seiten' }, collection: 'pages', many: true }),
  data: jsonField({ label: { en: 'Data', de: 'Daten' } }),
  rows: repeaterField({ label: { en: 'Rows', de: 'Zeilen' }, fields: {
    title: textField({ label: { en: 'Title', de: 'Titel' } }),
    count: numberField({ label: { en: 'Number', de: 'Zahl' } }),
    when: datetimeField({ label: { en: 'Date and time', de: 'Datum und Zeit' } }),
    target: linkField({ label: { en: 'Link', de: 'Link' } }),
    active: booleanField({ label: { en: 'Active', de: 'Aktiv' } }),
  } }),
})
defineBlock({ label: { en: 'Every field', de: 'Alle Feldarten' }, icon: 'list' })
</script>

<template>
  <section>{{ text }}</section>
</template>
