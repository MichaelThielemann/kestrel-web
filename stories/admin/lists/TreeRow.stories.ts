import type { Meta, StoryObj } from '@storybook/vue3-vite'
import '#kestrel-admin/components/BlockTree.vue'
import BlockTreeRow from '#kestrel-admin/components/BlockTreeRow.vue'
import { indentStyle, rootIndent, slotIndent } from '#kestrel-admin/utils/block-tree-indent'
import { forcedOn, labelStyle, matrixStyle } from '../../support/states'

const base = {
  label: 'Teaser',
  excerpt: 'Neue Räume am Hafen',
  icon: 'blocks',
  index: 1,
  total: 3,
  selected: false,
  directError: false,
  nestedError: false,
}
const nested = indentStyle(slotIndent(rootIndent, 2))

const meta = {
  title: 'Admin/Lists/TreeRow',
  component: BlockTreeRow,
  args: base,
  render: (args) => ({
    components: { BlockTreeRow },
    setup: () => ({ args }),
    template: `<div class="block-tree" style="max-width: 248px; padding: 16px; background: var(--k-bg-surface)">
      <ul class="block-tree__list"><li class="block-tree__node"><BlockTreeRow v-bind="args" /></li></ul>
    </div>`,
  }),
} satisfies Meta<typeof BlockTreeRow>

export default meta
type Story = StoryObj<typeof meta>

export const Normal: Story = {}
export const Hover: Story = { parameters: forcedOn({ hover: ['.block-tree__node-label', '.block-tree__row'] }) }
export const Selected: Story = { args: { selected: true } }
export const SelectedHover: Story = {
  args: { selected: true },
  parameters: forcedOn({ hover: ['.block-tree__node-label', '.block-tree__row'] }),
}
export const Focus: Story = {
  parameters: forcedOn({ focusVisible: '.block-tree__node-label', focusWithin: '.block-tree__row' }),
}
export const Hidden: Story = { args: { hidden: true, hideable: true } }
export const HiddenByParent: Story = { args: { hiddenByParent: true } }
export const Error: Story = { args: { directError: true, errorMessage: 'Pflichtfeld Titel fehlt' } }
export const ReadOnly: Story = { args: { readonly: true } }
export const Nested: Story = {
  args: { icon: 'image', label: 'Bild', excerpt: 'Hafenansicht bei Nacht' },
  render: (args) => ({
    components: { BlockTreeRow },
    setup: () => ({ args, nested }),
    template: `<div class="block-tree" style="max-width: 248px; padding: 16px; background: var(--k-bg-surface)">
      <ul class="block-tree__list" :style="nested"><li class="block-tree__node"><BlockTreeRow v-bind="args" /></li></ul>
    </div>`,
  }),
}
export const Expanded: Story = {
  args: { collapsible: true, expanded: true, label: 'Kartenraster', excerpt: 'Unsere Leistungen' },
}
export const Collapsed: Story = {
  args: { collapsible: true, expanded: false, label: 'Kartenraster', excerpt: 'Unsere Leistungen' },
}
export const LongContent: Story = {
  args: { excerpt: 'Ein sehr langer Text, der in der Zeile abgeschnitten werden muss, weil er nicht passt' },
}
export const NestedError: Story = { args: { collapsible: true, expanded: false, nestedError: true } }
export const KeptBlock: Story = { args: { kept: 'edited' } }

export const States: Story = {
  render: () => ({
    components: { BlockTreeRow },
    setup: () => ({ base, matrixStyle, labelStyle, nested }),
    template: `<div class="block-tree" :style="matrixStyle + '; padding: 16px; max-width: 420px; background: var(--k-bg-surface)'">
      <span :style="labelStyle">rest</span>
      <ul class="block-tree__list"><li class="block-tree__node"><BlockTreeRow v-bind="base" /></li></ul>
      <span :style="labelStyle">selected</span>
      <ul class="block-tree__list"><li class="block-tree__node block-tree__node--selected"><BlockTreeRow v-bind="base" selected /></li></ul>
      <span :style="labelStyle">hidden</span>
      <ul class="block-tree__list"><li class="block-tree__node"><BlockTreeRow v-bind="base" hidden hideable /></li></ul>
      <span :style="labelStyle">collapsible, open</span>
      <ul class="block-tree__list"><li class="block-tree__node"><BlockTreeRow v-bind="base" collapsible expanded /></li></ul>
      <span :style="labelStyle">collapsible, closed</span>
      <ul class="block-tree__list"><li class="block-tree__node"><BlockTreeRow v-bind="base" collapsible :expanded="false" /></li></ul>
      <span :style="labelStyle">with add button</span>
      <ul class="block-tree__list"><li class="block-tree__node"><BlockTreeRow v-bind="base"><template #add><button type="button" class="block-tree__add-btn block-tree__add-btn--icon" aria-label="Block hinzufügen"><KestrelUiIcon name="plus" :size="16" /></button></template></BlockTreeRow></li></ul>
      <span :style="labelStyle">nested, level 2</span>
      <ul class="block-tree__list" :style="nested"><li class="block-tree__node"><BlockTreeRow v-bind="base" icon="image" label="Bild" excerpt="Hafenansicht" /></li></ul>
      <span :style="labelStyle">hidden by parent</span>
      <ul class="block-tree__list"><li class="block-tree__node"><BlockTreeRow v-bind="base" hidden-by-parent /></li></ul>
      <span :style="labelStyle">read only</span>
      <ul class="block-tree__list"><li class="block-tree__node"><BlockTreeRow v-bind="base" readonly /></li></ul>
      <span :style="labelStyle">.is-dragging</span>
      <ul class="block-tree__list"><li class="block-tree__node is-dragging"><BlockTreeRow v-bind="base" /></li></ul>
      <span :style="labelStyle">.is-drop-target</span>
      <ul class="block-tree__list" style="padding-top: 8px"><li class="block-tree__node"><div class="block-tree__indicator is-drop-target" aria-hidden="true"></div><BlockTreeRow v-bind="base" /></li></ul>
      <span :style="labelStyle">error</span>
      <ul class="block-tree__list"><li class="block-tree__node block-tree__node--error"><BlockTreeRow v-bind="base" direct-error error-message="Pflichtfeld Titel fehlt" /></li></ul>
    </div>`,
  }),
}
