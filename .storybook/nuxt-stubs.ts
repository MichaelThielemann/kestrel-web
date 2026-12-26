import { defineComponent, h, ref } from "vue";
import type { Ref } from "vue";
import { boundaryCast } from "#kestrel/cast";

const cookies = new Map<string, Ref<unknown>>();
const states = new Map<string, Ref<unknown>>();
const app = { hooks: {}, payload: {}, $config: { public: {}, app: { baseURL: "/" } } };

function readCookie(name: string): string | undefined {
  const pair = document.cookie.split("; ").find((entry) => entry.startsWith(`${name}=`));
  return pair === undefined ? undefined : decodeURIComponent(pair.slice(name.length + 1));
}

/** The cookie ref the admin's composables share, so the Storybook toolbar can switch theme and language live. */
export function cookieRef(name: string, fallback: () => unknown = () => null): Ref<unknown> {
  let cookie = cookies.get(name);
  if (cookie === undefined) {
    cookie = ref(readCookie(name) ?? fallback());
    cookies.set(name, cookie);
  }
  return cookie;
}

/** Stand-in for Nuxt's `useCookie`: one shared ref per cookie name, held in memory. */
export function useCookie<T>(name: string, options: { default?: () => T } = {}): Ref<T> {
  return boundaryCast<Ref<T>>(cookieRef(name, options.default), "host");
}

/** Stand-in for Nuxt's `useState`: one shared ref per key. */
export function useState<T>(key: string, init?: () => T): Ref<T> {
  let state = states.get(key);
  if (state === undefined) {
    state = ref(init === undefined ? undefined : init());
    states.set(key, state);
  }
  return boundaryCast<Ref<T>>(state, "host");
}

/** Stand-in for Nuxt's `useNuxtApp`: one app object for the whole preview. */
export function useNuxtApp(): typeof app {
  return app;
}

/** Stand-in for Nuxt's `useRuntimeConfig`. */
export function useRuntimeConfig(): typeof app.$config {
  return app.$config;
}

/** Stand-in for Nuxt's `useRequestURL`: the preview page's own URL. */
export function useRequestURL(): URL {
  return new URL(window.location.href);
}

/** Stand-in for Nuxt's `navigateTo`: stories never leave their page. */
export function navigateTo(): Promise<void> {
  return Promise.resolve();
}

/** Stand-in for Nuxt's `useRouter`. */
export function useRouter(): { push: () => Promise<void>; replace: () => Promise<void>; afterEach: () => () => void; beforeEach: () => () => void } {
  return { push: navigateTo, replace: navigateTo, afterEach: () => () => {}, beforeEach: () => () => {} };
}

/** Stand-in for Nuxt's `useRoute`. */
export function useRoute(): { path: string; query: Record<string, string>; params: Record<string, string>; fullPath: string } {
  return { path: "/admin", fullPath: "/admin", query: {}, params: {} };
}

/** Stand-in for Nuxt's `useHead`: stories have no document head to manage. */
export function useHead(): void {}

/** Stand-in for `<NuxtLink>`: a plain link that keeps its attributes and slot. */
export const NuxtLink = defineComponent({
  name: "NuxtLink",
  inheritAttrs: true,
  props: { to: { type: String, default: "" } },
  setup(props, { slots }) {
    return () => h("a", { href: props.to }, slots.default?.());
  },
});

/** Stand-in for Nuxt's global `$fetch`: a request of a story stays open, so the story shows what it is given. */
export const fetchNothing = Object.assign((): Promise<never> => new Promise<never>(() => {}), { create: () => fetchNothing });
