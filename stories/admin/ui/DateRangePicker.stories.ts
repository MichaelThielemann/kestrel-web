import type { Meta, StoryObj } from "@storybook/vue3-vite";
import { ref } from "vue";
import DateRangePicker from "#kestrel-admin/components/ui/DateRangePicker.vue";
import Field from "#kestrel-admin/components/ui/Field.vue";
import { forced, forcedOn, labelStyle, matrixStyle } from "../../support/states";

type Range = { from: string | null; to: string | null };

const range: Range = { from: "2026-12-01", to: "2026-12-24" };
const timed: Range = { from: "2026-12-01T08:00", to: "2026-12-24T18:00" };

const meta = {
  title: "Admin/UI/DateRangePicker",
  component: DateRangePicker,
  args: { precision: "date", disabled: false, locale: "de-DE", ariaLabel: "Veröffentlichungszeitraum", invalid: false, warning: false, required: false },
  argTypes: {
    precision: { control: "inline-radio", options: ["date", "datetime", "time"] },
  },
  render: (args) => ({
    components: { DateRangePicker },
    setup: () => ({ args, value: ref<Range | null>({ ...range }) }),
    template: '<div style="max-width: 28rem"><DateRangePicker v-bind="args" v-model="value" /></div>',
  }),
} satisfies Meta<typeof DateRangePicker>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Normal: Story = {};
export const Empty: Story = {
  render: (args) => ({
    components: { DateRangePicker },
    setup: () => ({ args, value: ref<Range | null>(null) }),
    template: '<div style="max-width: 28rem"><DateRangePicker v-bind="args" v-model="value" /></div>',
  }),
};
export const WithTime: Story = {
  args: { precision: "datetime" },
  render: (args) => ({
    components: { DateRangePicker },
    setup: () => ({ args, value: ref<Range | null>({ ...timed }) }),
    template: '<div style="max-width: 32rem"><DateRangePicker v-bind="args" v-model="value" /></div>',
  }),
};
export const WithTimeNarrow: Story = {
  args: { precision: "datetime" },
  render: (args) => ({
    components: { DateRangePicker },
    setup: () => ({ args, value: ref<Range | null>({ ...timed }) }),
    template: '<div style="width: 288px"><DateRangePicker v-bind="args" v-model="value" /></div>',
  }),
};
export const Narrow: Story = {
  render: (args) => ({
    components: { DateRangePicker },
    setup: () => ({ args, value: ref<Range | null>({ ...range }) }),
    template: '<div style="width: 288px"><DateRangePicker v-bind="args" v-model="value" /></div>',
  }),
};
export const EndBeforeStart: Story = {
  args: { invalid: "to" },
  render: (args) => ({
    components: { DateRangePicker },
    setup: () => ({ args, value: ref<Range | null>({ from: "2026-12-24", to: "2026-12-01" }) }),
    template: '<div style="max-width: 28rem"><DateRangePicker v-bind="args" v-model="value" /></div>',
  }),
};
export const TimeOfDayNarrow: Story = {
  args: { precision: "time", ariaLabel: "Öffnungszeiten" },
  render: (args) => ({
    components: { DateRangePicker },
    setup: () => ({ args, value: ref<Range | null>({ from: "09:00", to: "17:30" }) }),
    template: '<div style="width: 288px"><DateRangePicker v-bind="args" v-model="value" /></div>',
  }),
};
export const TimeOfDayReadOnly: Story = { ...TimeOfDayNarrow, args: { ...TimeOfDayNarrow.args, readonly: true } };
export const TimeOfDayDisabled: Story = { ...TimeOfDayNarrow, args: { ...TimeOfDayNarrow.args, disabled: true } };
export const Open: Story = {
  play: ({ canvasElement }) => {
    canvasElement.querySelector<HTMLElement>(".ui-datepicker__trigger")?.click();
  },
};
export const OpenTo: Story = {
  play: ({ canvasElement }) => {
    canvasElement.querySelectorAll<HTMLElement>(".ui-datepicker__trigger")[1]?.click();
  },
};
export const OpenWithTimeNarrow: Story = {
  ...WithTimeNarrow,
  play: ({ canvasElement }) => {
    canvasElement.querySelector<HTMLElement>(".ui-datepicker__trigger")?.click();
  },
};
export const Hover: Story = { parameters: forcedOn({ hover: [".ui-datepicker__field"] }) };
export const Pressed: Story = { parameters: forcedOn({ active: [".ui-datepicker__trigger"] }) };
export const Focus: Story = { parameters: forced("focusVisible") };
export const Disabled: Story = { args: { disabled: true } };
export const Invalid: Story = { args: { invalid: true } };
export const ReadOnly: Story = { args: { readonly: true } };
export const Warning: Story = {
  render: (args) => ({
    components: { DateRangePicker, Field },
    setup: () => ({ args, value: ref<Range | null>({ from: "2024-03-05", to: "2024-03-12" }) }),
    template: `
      <div style="max-width: 24rem">
        <Field v-slot="f" label="Veröffentlichung" warning="Das Datum liegt in der Vergangenheit.">
          <DateRangePicker v-bind="args" v-model="value" :warning="f.class === 'is-warning'" :describedby="f['aria-describedby']" />
        </Field>
      </div>`,
  }),
};

const STATES = ["normal", "hover", "pressed", "focus", "readonly", "error", "warning", "disabled"] as const;

export const Matrix: Story = {
  parameters: forcedOn({
    hover: ["#dr-hover .ui-datepicker__field"],
    active: ["#dr-pressed .ui-datepicker__trigger"],
    focusVisible: ["#dr-focus .ui-datepicker__trigger"],
  }),
  render: () => ({
    components: { DateRangePicker },
    setup: () => ({ states: STATES, range, matrixStyle, labelStyle }),
    template: `
      <div :style="matrixStyle">
        <template v-for="state in states" :key="state">
          <span :style="labelStyle">{{ state }}</span>
          <div :id="'dr-' + state" style="max-width: 28rem">
            <DateRangePicker
              locale="de-DE"
              precision="date"
              :model-value="range"
              :aria-label="'Zeitraum ' + state"
              :invalid="state === 'error'"
              :warning="state === 'warning'"
              :readonly="state === 'readonly'"
              :disabled="state === 'disabled'"
            />
          </div>
        </template>
      </div>`,
  }),
};
