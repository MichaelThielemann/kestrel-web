import type { Meta, StoryObj } from "@storybook/vue3-vite";
import "#kestrel-admin/components/BlockTree.vue";
import BlockTreeRow from "#kestrel-admin/components/BlockTreeRow.vue";
import { forcedOn, labelStyle, matrixStyle } from "../../support/states";

const base = { label: "Teaser", excerpt: "Neue Räume am Hafen", index: 1, total: 3, selected: false, directError: false, nestedError: false, moveHintId: "tree-hint" };

const meta = {
  title: "Admin/Lists/TreeRow",
  component: BlockTreeRow,
  args: base,
  render: (args) => ({
    components: { BlockTreeRow },
    setup: () => ({ args }),
    template: `<div class="block-tree" style="max-width: 248px; padding: 16px; background: var(--k-bg-surface)">
      <ul class="block-tree__list"><li class="block-tree__node"><BlockTreeRow v-bind="args" /></li></ul>
      <p id="tree-hint" hidden>Die Pfeile verschieben den Block.</p>
    </div>`,
  }),
} satisfies Meta<typeof BlockTreeRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Normal: Story = {};
export const Hover: Story = { parameters: forcedOn({ hover: [".block-tree__node-label", ".block-tree__row"] }) };
export const Selected: Story = { args: { selected: true } };
export const SelectedHover: Story = { args: { selected: true }, parameters: forcedOn({ hover: [".block-tree__node-label", ".block-tree__row"] }) };
export const Focus: Story = { parameters: forcedOn({ focusVisible: ".block-tree__node-label", focusWithin: ".block-tree__row" }) };
export const Hidden: Story = { args: { hidden: true, hideable: true } };
export const HiddenByParent: Story = { args: { hiddenByParent: true } };
export const Error: Story = { args: { directError: true, errorMessage: "Pflichtfeld Titel fehlt" } };
export const ReadOnly: Story = { args: { readonly: true } };

export const States: Story = {
  render: () => ({
    components: { BlockTreeRow },
    setup: () => ({ base, matrixStyle, labelStyle }),
    template: `<div class="block-tree" :style="matrixStyle + '; padding: 16px; max-width: 420px; background: var(--k-bg-surface)'">
      <span :style="labelStyle">rest</span>
      <ul class="block-tree__list"><li class="block-tree__node"><BlockTreeRow v-bind="base" /></li></ul>
      <span :style="labelStyle">selected</span>
      <ul class="block-tree__list"><li class="block-tree__node block-tree__node--selected"><BlockTreeRow v-bind="base" selected /></li></ul>
      <span :style="labelStyle">hidden</span>
      <ul class="block-tree__list"><li class="block-tree__node"><BlockTreeRow v-bind="base" hidden hideable /></li></ul>
      <span :style="labelStyle">.is-dragging</span>
      <ul class="block-tree__list"><li class="block-tree__node is-dragging"><BlockTreeRow v-bind="base" /></li></ul>
      <span :style="labelStyle">.is-drop-target</span>
      <ul class="block-tree__list" style="padding-top: 8px"><li class="block-tree__node"><div class="block-tree__indicator is-drop-target" aria-hidden="true"></div><BlockTreeRow v-bind="base" /></li></ul>
      <span :style="labelStyle">error</span>
      <ul class="block-tree__list"><li class="block-tree__node block-tree__node--error"><BlockTreeRow v-bind="base" direct-error error-message="Pflichtfeld Titel fehlt" /></li></ul>
      <p id="tree-hint" hidden>Die Pfeile verschieben den Block.</p>
    </div>`,
  }),
};
