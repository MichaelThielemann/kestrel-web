import type { Meta, StoryObj } from "@storybook/vue3-vite";
import { ref } from "vue";
import FieldChoice from "#kestrel-admin/components/field/Choice.vue";
import type { FieldDef } from "#kestrel-admin/types/kestrel";

const field: FieldDef = {
  type: "choice",
  required: false,
  options: {
    multiple: true,
    sortable: true,
    choices: [
      { value: "mail", label: "E-Mail" },
      { value: "print", label: "Drucken" },
      { value: "link", label: "Link kopieren" },
    ],
  },
};

const at = (width: number) => () => ({
  components: { FieldChoice },
  setup: () => ({ field, value: ref<string[]>(["print", "fax", "mail"]) }),
  template: `<div style="max-width: ${width}px; padding: 16px; background: var(--k-bg-surface)">
    <FieldChoice :field="field" name="Teilen-Schaltflächen" locale="de" v-model="value" />
  </div>`,
});

const meta = {
  title: "Admin/Lists/ChoiceSortable",
  render: at(320),
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const StaleValue: Story = {};
export const StaleValueWide: Story = { render: at(560) };
