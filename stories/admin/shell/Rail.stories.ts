import type { Meta, StoryObj } from "@storybook/vue3-vite";
import { computed, defineComponent, onMounted, onUnmounted, provide, ref } from "vue";
import "#kestrel-admin/assets/scss/_shell.scss";
import AdminBar from "#kestrel-admin/components/AdminBar.vue";
import RailLink from "#kestrel-admin/components/AdminRailLink.vue";
import RailTip from "#kestrel-admin/components/AdminRailTip.vue";
import Badge from "#kestrel-admin/components/ui/Badge.vue";
import Brand from "#kestrel-admin/components/ui/Brand.vue";
import Button from "#kestrel-admin/components/ui/Button.vue";
import Icon from "#kestrel-admin/components/ui/Icon.vue";
import { RAIL_COLLAPSED } from "#kestrel-admin/utils/rail";
import { forcedOn } from "../../support/states";

const Rail = defineComponent({
  name: "RailStory",
  components: { AdminBar, RailLink, RailTip, Badge, Brand, Button, Icon },
  props: { collapsed: { type: Boolean, default: false }, longLabel: { type: Boolean, default: false } },
  setup(props) {
    const frame = ref<HTMLElement | null>(null);
    const collapsed = computed(() => props.collapsed);
    provide(RAIL_COLLAPSED, collapsed);
    const toggleLabel = computed(() => (props.collapsed ? "Seitenleiste ausklappen" : "Seitenleiste einklappen"));
    const toggleText = computed(() => (props.collapsed ? "Ausklappen" : "Einklappen"));
    onMounted(() => frame.value?.closest(".admin")?.classList.toggle("admin--rail-collapsed", props.collapsed));
    onUnmounted(() => frame.value?.closest(".admin")?.classList.remove("admin--rail-collapsed"));
    return { frame, toggleLabel, toggleText };
  },
  template: `<div ref="frame" style="display: flex; width: 100%; height: 560px; border: 1px solid var(--k-border); background: var(--k-bg-canvas)">
    <aside class="admin__rail" style="position: relative; height: 100%">
      <div class="rail__panel">
        <a href="/admin" class="rail__brand"><Brand /><span class="rail__brand-word rail__label">kestrel</span></a>
        <nav class="rail__navigation" aria-label="Hauptnavigation">
          <div class="rail__nav">
            <RailLink to="/admin" exact class="rail__item--dashboard" icon="home" label="Übersicht" />
            <div class="admin-nav" role="group" aria-label="Sammlungen">
              <RailLink to="/admin/pages" icon="file-text" label="Seiten" />
              <RailLink to="/admin/blog" icon="newspaper" label="Blog" />
              <RailLink to="/admin/events" icon="calendar" :label="longLabel ? 'Termine, Veranstaltungen und Führungen' : 'Termine'" />
              <RailLink to="/admin/media" icon="image" label="Mediathek" />
            </div>
          </div>
          <div class="rail__foot">
            <RailLink to="/admin/insights" icon="activity" label="Insights" />
            <RailLink to="/admin/system" icon="settings" label="System" tip="System · 3 Zustellungen fehlgeschlagen">
              <Badge variant="counter" class="rail__badge" aria-hidden="true">3</Badge>
            </RailLink>
          </div>
        </nav>
        <div class="rail__tools">
          <RailTip :label="toggleLabel">
            <Button variant="bare" class="rail__item rail__toggle" :aria-label="toggleLabel">
              <Icon :name="collapsed ? 'panel-left-open' : 'panel-left-close'" class="rail__icon" :size="20" />
              <span class="rail__label">{{ toggleText }}</span>
            </Button>
          </RailTip>
        </div>
      </div>
    </aside>
    <div style="flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column">
      <AdminBar title="Übersicht">
        <Button variant="secondary" icon="upload">Medien hochladen</Button>
        <Button variant="primary" icon="plus">Neue Seite</Button>
      </AdminBar>
    </div>
  </div>`,
});

const meta = {
  title: "Admin/Shell/Rail",
  component: Rail,
  args: { collapsed: false, longLabel: false },
  render: (args) => ({
    components: { Rail },
    setup: () => ({ args }),
    template: "<Rail :key=\"String(args.collapsed)\" v-bind=\"args\" />",
  }),
} satisfies Meta<typeof Rail>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Expanded: Story = {};
export const Collapsed: Story = { args: { collapsed: true } };
export const EntryHover: Story = { parameters: forcedOn({ hover: ["a[href='/admin/blog']"] }) };
export const EntryPressed: Story = { parameters: forcedOn({ active: ["a[href='/admin/blog']"] }) };
export const EntryFocus: Story = { parameters: forcedOn({ focusVisible: ["a[href='/admin/blog']"] }) };
export const CurrentHover: Story = { parameters: forcedOn({ hover: [".rail__item--dashboard"] }) };
export const CollapsedFocus: Story = { args: { collapsed: true }, parameters: forcedOn({ focusVisible: ["a[href='/admin/blog']"] }) };
export const LongLabel: Story = { args: { longLabel: true } };
