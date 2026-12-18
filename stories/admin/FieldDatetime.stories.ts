import type { Meta, StoryObj } from "@storybook/vue3-vite";
import { ref } from "vue";
import { boundaryCast } from "#kestrel/cast";
import type { FieldDef } from "#kestrel-admin/types/kestrel";
import FieldDatetime from "#kestrel-admin/components/field/Datetime.vue";

const meta = {
  title: "Admin/Fields/Datetime",
  component: FieldDatetime,
} satisfies Meta<typeof FieldDatetime>;

export default meta;
type Story = StoryObj<typeof meta>;

const STORED = Date.UTC(2026, 10, 24, 8, 0);

function story(precision: "date" | "datetime" | "time", label: string, opener: string): Story {
  return {
    args: { field: boundaryCast<FieldDef>({ type: "datetime", label, options: { precision } }, "json"), name: label, locale: "de" },
    render: (args) => ({
      components: { FieldDatetime },
      setup: () => ({ args, value: ref<unknown>(STORED) }),
      template: '<div style="width: 288px"><FieldDatetime v-bind="args" v-model="value" /></div>',
    }),
    play: ({ canvasElement }) => {
      canvasElement.querySelector<HTMLElement>(opener)?.click();
    },
  };
}

export const DateOpen: Story = story("date", "Veröffentlicht am", ".ui-datepicker__trigger");
export const DateTimeOpen: Story = story("datetime", "Geplant für", ".ui-datepicker__trigger");
export const TimeOpen: Story = story("time", "Beginn", ".ui-time__toggle");
