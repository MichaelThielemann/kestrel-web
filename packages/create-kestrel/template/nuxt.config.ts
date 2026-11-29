export default defineNuxtConfig({
  compatibilityDate: "2026-08-28",
  extends: ["@michaelthielemann/kestrel-web"],
  runtimeConfig: { public: { kestrelTimeZone: __TIME_ZONE__ } },
});
