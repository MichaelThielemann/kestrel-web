<script setup lang="ts">
const failure = () => createError({ statusCode: 503, statusMessage: "internal-feed closed", message: "http://127.0.0.1:65099/internal-feed?key=SECRETKEY", data: { url: "http://127.0.0.1:65099/internal-feed?key=SECRETKEY" } });
const fail = (): never => { throw failure(); };

const at = useRoute().query.at;
const nuxtApp = useNuxtApp();
if (at === "setup") fail();
if (at === "head") useHead({ title: fail });
if (at === "headEntry") useHead(() => fail());
if (at === "attribute") useHead({ htmlAttrs: { "data-feed": fail } });
if (at === "headHook") injectHead().hooks?.hook("tags:resolve", fail);
if (at === "prefetch") onServerPrefetch(() => Promise.reject(failure()));
if (at === "rendered") nuxtApp.hook("app:rendered", fail);
if (at === "api") await useRequestFetch()("/api/none-such").catch((error: { data?: unknown }) => { console.error("api answered", JSON.stringify(error.data)); });
</script>

<template>
  <main>
    <p>MOMENT</p>
    <p v-if="at === 'template'">{{ fail() }}</p>
  </main>
</template>
