import { isKnownTimeZone, timeZoneSetting } from "../../time-zone";

export default defineNitroPlugin(() => {
  const value = useRuntimeConfig().public.kestrelTimeZone;
  const name = timeZoneSetting(value);
  if (name === "" || isKnownTimeZone(name)) return;
  throw new Error(`time zone: public.kestrelTimeZone (NUXT_PUBLIC_KESTREL_TIME_ZONE) must be an IANA time zone name such as "Europe/Berlin", got ${JSON.stringify(value)}`);
});
