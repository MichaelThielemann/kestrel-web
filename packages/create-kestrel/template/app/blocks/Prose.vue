<script setup lang="ts">
const props = defineProps({
  body: richtextField({
    required: true,
    label: { en: 'Text', de: 'Text' },
    headings: [2, 3, 4],
    formats: ['bold', 'italic', 'bulletList', 'orderedList', 'link', 'blockquote'],
  }),
})
defineBlock({ label: 'Prose', icon: 'file-text' })

const html = computed(() => stripBrokenPageLinks(resolveRichtextLinks(props.body ?? '', (collection, id) => linkHref({ type: 'internal', collection, id }))))
</script>

<template>
  <KestrelRichtext class="block-prose" :html="html" />
</template>

<style lang="scss">
.block-prose {
  max-width: 68ch;
  margin-inline: auto;
  padding: var(--space-4) var(--space-6);
  line-height: 1.6;

  h2, h3, h4 { margin-block: 1.2em 0.4em; font-weight: var(--weight-bold); }
  p { margin-block: 0.6em; }
  ul, ol { padding-inline-start: 1.5em; }
  a { color: var(--color-accent); text-decoration: underline; }
}
</style>
