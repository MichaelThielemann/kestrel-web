import type { Meta, StoryObj } from "@storybook/vue3-vite";
import { ref } from "vue";
import TimeInput from "#kestrel-admin/components/ui/TimeInput.vue";
import Field from "#kestrel-admin/components/ui/Field.vue";
import { forced, forcedOn, labelStyle, matrixStyle } from "../../support/states";

const meta = {
  title: "Admin/UI/TimeInput",
  component: TimeInput,
  args: { disabled: false },
  render: (args) => ({
    components: { TimeInput },
    setup: () => ({ args, value: ref<string | null>("09:30") }),
    template: '<div style="max-width: 10rem"><TimeInput v-bind="args" v-model="value" aria-label="Veröffentlichungszeit" /></div>',
  }),
} satisfies Meta<typeof TimeInput>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Normal: Story = {};
export const Empty: Story = {
  render: (args) => ({
    components: { TimeInput },
    setup: () => ({ args, value: ref<string | null>(null) }),
    template: '<div style="max-width: 10rem"><TimeInput v-bind="args" v-model="value" aria-label="Veröffentlichungszeit" /></div>',
  }),
};
export const Open: Story = {
  play: ({ canvasElement }) => {
    canvasElement.querySelector<HTMLElement>(".ui-time__toggle")?.click();
  },
};
export const TypedInvalid: Story = {
  play: ({ canvasElement }) => {
    const input = canvasElement.querySelector<HTMLInputElement>(".ui-time__input");
    if (!input) return;
    input.value = "25:00";
    input.dispatchEvent(new Event("input"));
    input.dispatchEvent(new Event("blur"));
  },
};
export const Hover: Story = { parameters: forced("hover") };
export const Pressed: Story = { parameters: forced("active") };
export const Focus: Story = { parameters: forced("focusVisible") };
export const Disabled: Story = { args: { disabled: true } };
export const ReadOnly: Story = {
  render: (args) => ({
    components: { TimeInput },
    setup: () => ({ args, value: ref<string | null>("14:00") }),
    template: '<div style="max-width: 10rem"><TimeInput v-bind="args" v-model="value" readonly aria-label="Veröffentlichungszeit" /></div>',
  }),
};
export const WithError: Story = {
  render: (args) => ({
    components: { TimeInput, Field },
    setup: () => ({ args, value: ref<string | null>(null), typed: ref(false) }),
    template: `
      <div style="max-width: 16rem">
        <Field v-slot="f" label="Veröffentlichungszeit" :error="typed ? null : 'Bitte wählen Sie eine Uhrzeit.'">
          <TimeInput v-bind="{ ...args, ...f }" v-model="value" @invalid="typed = $event" />
        </Field>
      </div>`,
  }),
};

const STATES = ["normal", "hover", "pressed", "focus", "readonly", "error", "warning", "disabled"] as const;

export const Matrix: Story = {
  parameters: forcedOn({
    hover: ["#time-hover"],
    active: ["#time-pressed"],
    focusVisible: ["#time-focus"],
  }),
  render: () => ({
    components: { TimeInput },
    setup: () => ({ states: STATES, matrixStyle, labelStyle }),
    template: `
      <div :style="matrixStyle">
        <template v-for="state in states" :key="state">
          <span :style="labelStyle">{{ state }}</span>
          <div style="max-width: 10rem">
            <TimeInput
              :id="'time-' + state"
              model-value="09:30"
              :aria-label="'Uhrzeit ' + state"
              :aria-invalid="state === 'error' ? 'true' : undefined"
            :class="{ 'is-warning': state === 'warning' }"
              :readonly="state === 'readonly'"
              :disabled="state === 'disabled'"
            />
          </div>
        </template>
      </div>`,
  }),
};
