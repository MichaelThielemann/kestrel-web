import { userEvent } from "storybook/test";
import type { Meta, StoryObj } from "@storybook/vue3-vite";
import { ref } from "vue";
import { boundaryCast } from "#kestrel/cast";
import type { FieldDef } from "#kestrel-admin/types/kestrel";
import FieldDatetime from "#kestrel-admin/components/field/Datetime.vue";
import FieldLayout from "#kestrel-admin/components/field/Layout.vue";
import DatetimeZoneNotice from "#kestrel-admin/components/field/DatetimeZoneNotice.vue";
import { useRuntimeConfig } from "../../.storybook/nuxt-stubs";

const meta = {
  title: "Admin/Fields/Datetime",
  component: FieldDatetime,
} satisfies Meta<typeof FieldDatetime>;

export default meta;
type Story = StoryObj<typeof meta>;

const STORED = Date.UTC(2026, 10, 24, 8, 0);

function story(precision: "date" | "datetime" | "time", label: string, opener?: string): Story {
  return {
    beforeEach: () => {
      Reflect.set(useRuntimeConfig().public, "kestrelTimeZone", "Europe/Berlin");
    },
    args: { field: boundaryCast<FieldDef>({ type: "datetime", label, options: { precision } }, "json"), name: label, locale: "de" },
    render: (args) => ({
      components: { FieldDatetime },
      setup: () => ({ args, value: ref<unknown>(STORED) }),
      template: '<div style="width: 288px"><FieldDatetime v-bind="args" v-model="value" /></div>',
    }),
    play: ({ canvasElement }) => {
      if (opener) canvasElement.querySelector<HTMLElement>(opener)?.click();
    },
  };
}

export const DateOpen: Story = story("date", "Veröffentlicht am", ".ui-datepicker__trigger");
export const DateTimeOpen: Story = story("datetime", "Start", ".ui-datepicker__trigger");
export const TimeOpen: Story = story("time", "Beginn", ".ui-time__toggle");
export const DateTimeTimeListOpen: Story = story("datetime", "Start", ".ui-datepicker__clock .ui-time__toggle");
export const DateTimeClosed: Story = story("datetime", "Start");
export const TimeClosed: Story = story("time", "Beginn");

const FORM_FIELDS = boundaryCast<Record<string, FieldDef>>({
  title: { type: "text", label: "Titel" },
  publishAt: { type: "datetime", label: "Start", options: { precision: "datetime" } },
  opensAt: { type: "datetime", label: "Beginn", options: { precision: "time" } },
}, "json");

export const InForm: Story = {
  args: { field: FORM_FIELDS.publishAt!, name: "Start", locale: "de" },
  beforeEach: () => {
    Reflect.set(useRuntimeConfig().public, "kestrelTimeZone", "Europe/Berlin");
  },
  render: () => ({
    components: { FieldLayout, DatetimeZoneNotice },
    setup: () => {
      const values = ref<Record<string, unknown>>({ title: "Sommerfest", publishAt: STORED, opensAt: Date.UTC(1970, 0, 1, 13, 30) });
      const update = (name: string, value: unknown) => { values.value = { ...values.value, [name]: value }; };
      return { fields: FORM_FIELDS, values, update };
    },
    template: `
      <div style="width: 288px; display: flex; flex-direction: column; gap: 12px">
        <DatetimeZoneNotice :fields="fields" />
        <FieldLayout :fields="fields" :values="values" :errors="{}" locale="de" @update="update" />
      </div>`,
  }),
};

function partial(label: string, value: unknown, extra: Partial<{ error: string; disabled: boolean }> = {}): Story {
  return {
    ...story("datetime", label),
    args: { field: boundaryCast<FieldDef>({ type: "datetime", label, options: { precision: "datetime" } }, "json"), name: label, locale: "de", ...extra },
    render: (args) => ({
      components: { FieldDatetime },
      setup: () => ({ args, model: ref<unknown>(value) }),
      template: '<div style="width: 288px"><FieldDatetime v-bind="args" v-model="model" /></div>',
    }),
  };
}

export const DateTimeEmpty: Story = partial("Start", null);
export const DateTimeError: Story = partial("Start", null, { error: "This field is required. / Dieses Feld ist erforderlich." });
export const DateTimeDisabled: Story = partial("Start", STORED, { disabled: true });
export const DateTimeLongLabel: Story = partial("Scheduled time of publication on the public website / Geplanter Zeitpunkt der Veröffentlichung auf der öffentlichen Website", STORED);
export const DateTimeTimeMissing: Story = {
  ...partial("Start", null),
  play: async ({ canvasElement }) => {
    for (const [part, digits] of [["day", "24"], ["month", "11"], ["year", "2026"]] as const) {
      const segment = canvasElement.querySelector<HTMLElement>(`[data-reka-date-field-segment="${part}"]`);
      if (segment) await userEvent.type(segment, digits);
    }
  },
};
