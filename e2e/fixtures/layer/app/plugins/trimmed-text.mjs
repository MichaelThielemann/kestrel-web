import { defineNuxtPlugin, registerFieldComponent } from "#imports";
import { defineAsyncComponent } from "vue";

export default defineNuxtPlugin(() => {
  registerFieldComponent("trimmedText", defineAsyncComponent(() => import("../components/TrimmedText.vue")));
});
