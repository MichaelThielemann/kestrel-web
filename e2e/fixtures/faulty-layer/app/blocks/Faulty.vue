<script setup lang="ts">
const props = defineProps({
  fault: choiceField({
    default: "none",
    label: { en: "Fault", de: "Fehler" },
    choices: ["none", "setup", "template", "prefetch", "loader", "child", "asyncChild", "handled", "source", "head", "headHook", "feed", "feedPassedOn", "richtext"].map((value) => ({ value, label: value })),
  }),
  text: textField({ default: "", label: { en: "Text", de: "Text" } }),
});
defineBlock({ label: { en: "Faulty", de: "Fehlerblock" }, slots: ["inside"], icon: "circle-x" });

const broken: { deep?: { text: string } } = {};
const Loader = defineAsyncComponent(() => Promise.reject(new Error("fault loader")));

if (props.fault === "setup") throw new Error("fault setup");
if (props.fault === "source" && import.meta.server && process.getBuiltinModule("node:fs").existsSync(process.env.KESTREL_E2E_FAULT_FILE ?? "")) throw Object.assign(new Error("connect ECONNREFUSED 127.0.0.1:9"), { code: "ECONNREFUSED" });
if (props.fault === "head") useHead({ title: () => broken.deep!.text });
if (props.fault === "headHook") injectHead().hooks?.hook("tags:resolve", () => { broken.deep!.text.trim(); });
if (props.fault === "prefetch") onServerPrefetch(() => Promise.reject(new Error("fault prefetch")));
const { error } = props.fault === "handled" ? useFetch("/api/none-such") : { error: ref(null) };
</script>

<template>
  <section class="block-faulty">
    <KestrelRichtext v-if="props.fault === 'richtext'" :html="props.text" />
    <p v-else>{{ props.text }}</p>
    <p v-if="props.fault === 'template'">{{ broken.deep!.text }}</p>
    <p v-if="error">handled</p>
    <Loader v-if="props.fault === 'loader'" />
    <FaultyChild v-if="props.fault === 'child'" />
    <FaultyAsyncChild v-if="props.fault === 'asyncChild'" />
    <FaultyFeed v-if="props.fault?.startsWith('feed')" :pass-on="props.fault === 'feedPassedOn'" />
    <slot name="inside" />
  </section>
</template>
