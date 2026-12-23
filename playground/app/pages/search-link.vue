<script setup lang="ts">
const { query, hits } = useSiteSearch({ fragment: 'suche', locale: 'de' })

function typed(event: Event): void {
  if (event.target instanceof HTMLInputElement) query.value = event.target.value
}
</script>

<template>
  <main lang="de">
    <h1>Suche mit Link</h1>
    <label for="search-link">Suchbegriff</label>
    <input id="search-link" :value="query" type="search" autocomplete="off" @input="typed">
    <ul>
      <li v-for="hit in hits" :key="hit.url">
        <NuxtLink :to="hit.url" :prefetch="false">
          <template v-for="(segment, index) in hit.title" :key="index">{{ segment.text }}</template>
        </NuxtLink>
      </li>
    </ul>
  </main>
</template>
