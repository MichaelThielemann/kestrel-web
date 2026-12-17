import type { Meta, StoryObj } from "@storybook/vue3-vite";
import { ref } from "vue";
import FileInput from "#kestrel-admin/components/ui/FileInput.vue";
import Field from "#kestrel-admin/components/ui/Field.vue";
import { forced, forcedOn, labelStyle, matrixStyle } from "../../support/states";

const meta = {
  title: "Admin/UI/FileInput",
  component: FileInput,
  args: { multiple: false, accept: "image/*", disabled: false },
  render: (args) => ({
    components: { FileInput },
    setup: () => {
      const names = ref<string[]>([]);
      const onSelect = (files: File[]): void => {
        names.value = files.map((f) => f.name);
      };
      return { args, names, onSelect };
    },
    template: `
      <div style="max-width: 24rem; display: grid; gap: 0.5rem">
        <FileInput v-bind="args" aria-label="Bild ersetzen" @select="onSelect" />
        <span v-if="names.length" style="font-size: 0.75rem">{{ names.join(', ') }}</span>
      </div>`,
  }),
} satisfies Meta<typeof FileInput>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Normal: Story = {};
export const Hover: Story = { parameters: forced("hover") };
export const Pressed: Story = { parameters: forced("active") };
export const Focus: Story = { parameters: forced("focusVisible") };
export const Disabled: Story = { args: { disabled: true } };
export const Multiple: Story = { args: { multiple: true, accept: "image/*,application/pdf" } };
export const WithError: Story = {
  render: (args) => ({
    components: { FileInput, Field },
    setup: () => ({ args }),
    template: `
      <div style="max-width: 24rem">
        <Field v-slot="f" label="Bild ersetzen" error="Die Datei ist größer als 8 MB.">
          <FileInput v-bind="{ ...args, ...f }" />
        </Field>
      </div>`,
  }),
};

const STATES = ["normal", "hover", "pressed", "focus", "disabled"] as const;

export const Matrix: Story = {
  parameters: forcedOn({
    hover: ["#file-hover"],
    active: ["#file-pressed"],
    focusVisible: ["#file-focus"],
  }),
  render: () => ({
    components: { FileInput },
    setup: () => ({ states: STATES, matrixStyle, labelStyle }),
    template: `
      <div :style="matrixStyle">
        <template v-for="state in states" :key="state">
          <span :style="labelStyle">{{ state }}</span>
          <FileInput :id="'file-' + state" :aria-label="'Datei ' + state" :disabled="state === 'disabled'" />
        </template>
      </div>`,
  }),
};
