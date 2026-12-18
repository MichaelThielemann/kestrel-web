import { ref } from "vue";
import type { Meta, StoryObj } from "@storybook/vue3-vite";
import Switch from "#kestrel-admin/components/ui/Switch.vue";
import { forced, forcedOn, labelStyle, matrixStyle } from "../../support/states";

const meta = {
  title: "Admin/UI/Switch",
  component: Switch,
  args: { label: "Seite veröffentlichen", disabled: false },
  render: (args) => ({
    components: { Switch },
    setup() {
      const value = ref(false);
      return { args, value };
    },
    template: '<Switch v-bind="args" v-model="value" />',
  }),
} satisfies Meta<typeof Switch>;

export default meta;
type Story = StoryObj<typeof meta>;

const on: Story["render"] = (args) => ({
  components: { Switch },
  setup() {
    const value = ref(true);
    return { args, value };
  },
  template: '<Switch v-bind="args" v-model="value" />',
});

export const Normal: Story = {};
export const Hover: Story = { parameters: forced("hover") };
export const Pressed: Story = { parameters: forced("active") };
export const Focus: Story = { parameters: forced("focusVisible") };
export const On: Story = { render: on };
export const OnHover: Story = { render: on, parameters: forced("hover") };
export const Disabled: Story = { args: { disabled: true } };
export const DisabledOn: Story = { args: { disabled: true }, render: on };
export const LongLabel: Story = {
  args: { label: "Änderungen automatisch veröffentlichen, sobald die Prüfung durch die Redaktion abgeschlossen ist" },
  render: (args) => ({
    components: { Switch },
    setup() {
      const value = ref(true);
      return { args, value };
    },
    template: '<div style="max-width: 18rem"><Switch v-bind="args" v-model="value" /></div>',
  }),
};

export const Matrix: Story = {
  parameters: forcedOn({ hover: ["#sw-hover-off", "#sw-hover-on"], active: ["#sw-pressed-off", "#sw-pressed-on"], focusVisible: ["#sw-focus-off", "#sw-focus-on"] }),
  render: () => ({
    components: { Switch },
    setup: () => ({ states: ["normal", "hover", "pressed", "focus", "disabled"], matrixStyle, labelStyle }),
    template: `
      <div :style="matrixStyle">
        <template v-for="state in states" :key="state">
          <span :style="labelStyle">{{ state }}</span>
          <div style="display: flex; gap: 1.5rem">
            <Switch :id="'sw-' + state + '-off'" label="Seite veröffentlichen" :model-value="false" :disabled="state === 'disabled'" />
            <Switch :id="'sw-' + state + '-on'" label="Kommentare erlauben" :model-value="true" :disabled="state === 'disabled'" />
          </div>
        </template>
      </div>`,
  }),
};
