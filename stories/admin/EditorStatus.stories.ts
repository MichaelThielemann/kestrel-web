import type { Meta, StoryObj } from "@storybook/vue3-vite";
import EditorStatus from "#kestrel-admin/components/EditorStatus.vue";
import { labelStyle, matrixStyle } from "../support/states";

const workflow = { field: "status", draft: "draft", done: "done", live: "live" };

const meta = {
  title: "Admin/EditorStatus",
  component: EditorStatus,
  args: { dirty: false, saving: false, workflow, status: "live" },
  render: (args) => ({
    components: { EditorStatus },
    setup: () => ({ args }),
    template: "<EditorStatus v-bind=\"args\" />",
  }),
} satisfies Meta<typeof EditorStatus>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Saved: Story = { args: { status: undefined, workflow: undefined } };
export const Published: Story = {};
export const Draft: Story = { args: { status: "draft" } };
export const Finished: Story = { args: { status: "done" } };
export const Unsaved: Story = { args: { dirty: true } };
export const Saving: Story = { args: { dirty: true, saving: true } };

export const Matrix: Story = {
  render: () => ({
    components: { EditorStatus },
    setup: () => ({ matrixStyle, labelStyle, workflow }),
    template: `<div :style="matrixStyle">
      <span :style="labelStyle">saved</span><EditorStatus :dirty="false" />
      <span :style="labelStyle">published</span><EditorStatus :dirty="false" :workflow="workflow" status="live" />
      <span :style="labelStyle">draft</span><EditorStatus :dirty="false" :workflow="workflow" status="draft" />
      <span :style="labelStyle">finished</span><EditorStatus :dirty="false" :workflow="workflow" status="done" />
      <span :style="labelStyle">unsaved</span><EditorStatus :dirty="true" />
      <span :style="labelStyle">saving</span><EditorStatus :dirty="true" :saving="true" />
    </div>`,
  }),
};
