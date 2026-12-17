import { ref } from "vue";
import type { Meta, StoryObj } from "@storybook/vue3-vite";
import Checkbox from "#kestrel-admin/components/ui/Checkbox.vue";
import Field from "#kestrel-admin/components/ui/Field.vue";
import { forced, forcedOn, labelStyle, matrixStyle } from "../../support/states";

const meta = {
  title: "Admin/UI/Checkbox",
  component: Checkbox,
  args: { disabled: false, indeterminate: false, standalone: false },
  render: (args) => ({
    components: { Checkbox },
    setup() {
      const value = ref(false);
      return { args, value };
    },
    template: '<label style="display: inline-flex; gap: 0.5rem; align-items: center"><Checkbox v-bind="args" v-model="value" /> Seite veröffentlichen</label>',
  }),
} satisfies Meta<typeof Checkbox>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Normal: Story = {};
export const Hover: Story = { parameters: forced("hover") };
export const Pressed: Story = { parameters: forced("active") };
export const Focus: Story = { parameters: forced("focusVisible") };
export const Checked: Story = {
  render: (args) => ({
    components: { Checkbox },
    setup: () => ({ args }),
    template: '<label style="display: inline-flex; gap: 0.5rem; align-items: center"><Checkbox v-bind="args" :model-value="true" /> Seite veröffentlichen</label>',
  }),
};
export const Indeterminate: Story = { args: { indeterminate: true } };
export const Disabled: Story = { args: { disabled: true } };
export const DisabledChecked: Story = {
  args: { disabled: true },
  render: (args) => ({
    components: { Checkbox },
    setup: () => ({ args }),
    template: '<label style="display: inline-flex; gap: 0.5rem; align-items: center"><Checkbox v-bind="args" :model-value="true" /> Seite veröffentlichen</label>',
  }),
};
export const Standalone: Story = {
  args: { standalone: true },
  render: (args) => ({
    components: { Checkbox },
    setup() {
      const value = ref(false);
      return { args, value };
    },
    template: '<Checkbox v-bind="args" v-model="value" aria-label="Zeile auswählen" />',
  }),
};
export const Invalid: Story = {
  render: (args) => ({
    components: { Checkbox, Field },
    setup() {
      const value = ref(false);
      return { args, value };
    },
    template: `
      <Field v-slot="f" error="Bitte bestätigen Sie die Veröffentlichung.">
        <label style="display: inline-flex; gap: 0.5rem; align-items: center"><Checkbox v-bind="{ ...args, ...f }" v-model="value" /> Veröffentlichung bestätigen</label>
      </Field>`,
  }),
};

export const Matrix: Story = {
  parameters: forcedOn({ hover: ["#cb-hover"], active: ["#cb-pressed"], focusVisible: ["#cb-focus"] }),
  render: () => ({
    components: { Checkbox },
    setup: () => ({ states: ["normal", "hover", "pressed", "focus", "disabled"], matrixStyle, labelStyle }),
    template: `
      <div :style="matrixStyle">
        <template v-for="state in states" :key="state">
          <span :style="labelStyle">{{ state }}</span>
          <div style="display: flex; gap: 1rem">
            <Checkbox :id="'cb-' + state" :model-value="false" :disabled="state === 'disabled'" :aria-label="state + ' leer'" />
            <Checkbox :model-value="true" :disabled="state === 'disabled'" :aria-label="state + ' gesetzt'" />
            <Checkbox :model-value="false" indeterminate :disabled="state === 'disabled'" :aria-label="state + ' gemischt'" />
          </div>
        </template>
      </div>`,
  }),
};
