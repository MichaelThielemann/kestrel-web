import type { Decorator } from "@storybook/vue3-vite";
import { defineComponent, h } from "vue";
import PortalHost from "#kestrel-admin/components/ui/PortalHost.vue";
import { cookieRef } from "./nuxt-stubs";

function pick(value: unknown, allowed: readonly string[], fallback: string): string {
  return typeof value === "string" && allowed.includes(value) ? value : fallback;
}

/**
 * Renders every story the way the admin layout renders a page: inside `.admin` with the chosen theme, next to the
 * portal host that overlays teleport into. Theme and language go through the cookie refs the admin's composables read.
 */
export const withAdminFrame: Decorator = (story, context) => {
  const theme = pick(context.globals.theme, ["light", "dark"], "light");
  const lang = pick(context.globals.lang, ["de", "en"], "de");
  cookieRef("kestrel-admin-theme").value = theme;
  cookieRef("kestrel-admin-lang").value = lang;
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.lang = lang;
  root.style.fontSize = "initial";

  const Story = story();
  return defineComponent({
    name: "AdminFrame",
    setup() {
      return () => [
        h(PortalHost, { key: `portal-${theme}` }),
        h("div", { class: "admin", "data-theme": theme, style: "min-height: 100vh; padding: 1.5rem; box-sizing: border-box; background: var(--color-bg); color: var(--color-text)" }, [
          h(Story, { key: `${theme}-${lang}` }),
        ]),
      ];
    },
  });
};
