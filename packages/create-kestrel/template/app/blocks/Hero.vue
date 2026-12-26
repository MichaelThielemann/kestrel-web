<script setup lang="ts">
const props = defineProps({
  heading: textField({ required: true, label: { en: 'Heading', de: 'Überschrift' } }),
  subheading: textField({ multiline: true, label: { en: 'Subheading', de: 'Unterzeile' } }),
  cta: linkField({ label: { en: 'Call to action', de: 'Call to Action' } }),
  image: mediaField({ accept: 'image', label: { en: 'Image', de: 'Bild' }, imageSizes: [{ name: 'hero', width: 1920, height: 840, fit: 'cover' }] }),
})
defineBlock({ label: 'Hero', slots: ['default'], icon: 'image' })

const ctaHref = useLinkHref(() => props.cta ?? null)
</script>

<template>
  <section class="block-hero">
    <h1 v-if="heading">{{ heading }}</h1>
    <p v-if="subheading" class="block-hero__subheading">{{ subheading }}</p>
    <KestrelImage v-if="image" :media="image" size="hero" sizes="100vw" alt="" class="block-hero__image" />
    <slot />
    <a v-if="ctaHref" :href="ctaHref" class="block-hero__cta">{{ cta?.label || ctaHref }}</a>
  </section>
</template>

<style lang="scss">
.block-hero {
  display: grid;
  gap: var(--space-4);
  padding: var(--space-8) var(--space-6);
  text-align: center;

  h1 {
    font-size: var(--text-3xl, 2.25rem);
    font-weight: var(--weight-bold);
    line-height: 1.15;
  }
  &__image {
    width: 100%;
    height: auto;
    border-radius: var(--radius-lg);
  }
  &__subheading {
    max-width: 60ch;
    justify-self: center;
    line-height: 1.5;
  }
  &__cta {
    justify-self: center;
    padding: var(--space-2) var(--space-4);
    border-radius: var(--radius-md);
    background: var(--color-accent);
    color: var(--color-on-accent, #fff);
    text-decoration: none;
  }
  &__cta:focus-visible {
    outline: 2px solid var(--color-primary);
    outline-offset: 2px;
  }
}
</style>
