<script setup lang="ts">
const props = defineProps({
  images: mediaField({ accept: 'image', multiple: true, label: { en: 'Images', de: 'Bilder' } }),
  share: choiceField({
    multiple: true,
    sortable: true,
    label: { en: 'Share buttons', de: 'Teilen-Schaltflächen' },
    choices: [
      { value: 'mail', label: { en: 'Email', de: 'E-Mail' } },
      { value: 'print', label: { en: 'Print', de: 'Drucken' } },
      { value: 'link', label: { en: 'Copy link', de: 'Link kopieren' } },
    ],
  }),
})
defineBlock({
  label: { en: 'Gallery', de: 'Galerie' },
  icon: 'image',
  imageSizes: [{ name: 'tile', width: 600 }],
  tags: ['media'],
})

const shareLabels: Record<string, string> = { mail: 'E-Mail', print: 'Drucken', link: 'Link kopieren' }
const shareList = computed(() => (props.share ?? []).map((value) => shareLabels[value] ?? value))
</script>

<template>
  <section class="block-gallery">
    <ul v-if="images?.length" class="block-gallery__grid">
      <li v-for="id in images" :key="id">
        <KestrelImage :media="id" size="tile" sizes="(min-width: 60rem) 20rem, 50vw" :alt="null" />
      </li>
    </ul>
    <ul v-if="shareList.length" class="block-gallery__share">
      <li v-for="label in shareList" :key="label">{{ label }}</li>
    </ul>
  </section>
</template>

<style lang="scss">
.block-gallery {
  padding: var(--space-4) var(--space-6);

  &__grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr));
    gap: var(--space-4);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  &__grid img {
    display: block;
    width: 100%;
    height: auto;
    border-radius: var(--radius-lg);
  }
  &__share {
    display: flex;
    gap: var(--space-4);
    margin: var(--space-4) 0 0;
    padding: 0;
    list-style: none;
  }
}
</style>
