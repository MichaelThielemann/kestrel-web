import { expect, userEvent, within } from 'storybook/test'
import type { Meta, StoryObj } from '@storybook/vue3-vite'
import Menu, { type MenuItem } from '#kestrel-admin/components/ui/Menu.vue'
import { forced } from '../../support/states'

const ITEMS: MenuItem[] = [
  { label: 'Bearbeiten', value: 'edit' },
  { label: 'Duplizieren', value: 'duplicate' },
  { label: 'Veröffentlichung zurückziehen', value: 'unpublish', disabled: true },
  { label: 'In den Papierkorb verschieben', value: 'trash', danger: true },
]

const meta = {
  title: 'Admin/UI/Menu',
  component: Menu,
  args: { items: ITEMS },
  render: (args) => ({
    components: { Menu },
    setup: () => ({ args }),
    template: `
      <Menu v-bind="args">
        <div id="menu-target" tabindex="0" style="padding: 2rem; border: 1px dashed var(--k-border); border-radius: var(--k-radius-md); max-width: 20rem">Rechtsklick auf die Seite „Über uns“</div>
      </Menu>`,
  }),
  play: ({ canvasElement }) => {
    const target = canvasElement.querySelector('#menu-target')
    target?.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: 120, clientY: 120 }),
    )
  },
} satisfies Meta<typeof Menu>

export default meta
type Story = StoryObj<typeof meta>

export const Open: Story = {}
export const HoveredItem: Story = { parameters: forced('hover') }
export const HighlightedItem: Story = {
  play: async ({ canvasElement }) => {
    canvasElement
      .querySelector('#menu-target')
      ?.dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: 120, clientY: 120 }),
      )
    await userEvent.hover(await within(canvasElement.ownerDocument.body).findByRole('menuitem', { name: 'Bearbeiten' }))
  },
}
export const HighlightedDangerItem: Story = {
  play: async ({ canvasElement }) => {
    canvasElement
      .querySelector('#menu-target')
      ?.dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: 120, clientY: 120 }),
      )
    const item = await within(canvasElement.ownerDocument.body).findByRole('menuitem', {
      name: 'In den Papierkorb verschieben',
    })
    await userEvent.hover(item)
    await expect(item).toHaveAttribute('data-highlighted')
  },
}
export const ManyItems: Story = {
  args: {
    items: Array.from({ length: 12 }, (_, index) => ({
      label: `Seite ${index + 1} verschieben`,
      value: `move-${index + 1}`,
    })),
  },
}
export const LongLabel: Story = {
  args: {
    items: [
      {
        label: 'Alle ausgewählten Seiten in den Papierkorb verschieben und Weiterleitungen anlegen',
        value: 'bulk-trash',
        danger: true,
      },
      { label: 'Bearbeiten', value: 'edit' },
    ],
  },
}
export const Closed: Story = {
  play: () => Promise.resolve(),
}
const VIEWS: MenuItem[] = [
  { label: 'A4', value: 'list' },
  { label: 'A5', value: 'grid', checked: true },
  { label: 'B5', value: 'tree' },
  { label: 'Letter', value: 'timeline', disabled: true },
]
const TOPICS: MenuItem[] = [
  { label: 'RSS', value: 'advice', checked: true },
  { label: 'PDF', value: 'press' },
  {
    label: 'Programme of events in the district / Veranstaltungsprogramm im Stadtteil',
    value: 'events',
    checked: true,
  },
  { label: 'Atom', value: 'archive', disabled: true },
]

export const SelectedItem: Story = { args: { items: VIEWS, selection: 'single' } }
export const SelectedItemHighlighted: Story = {
  args: { items: VIEWS, selection: 'single' },
  play: async ({ canvasElement }) => {
    canvasElement
      .querySelector('#menu-target')
      ?.dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: 120, clientY: 120 }),
      )
    await userEvent.hover(await within(canvasElement.ownerDocument.body).findByRole('menuitemradio', { name: 'A5' }))
  },
}
export const MultipleItems: Story = { args: { items: TOPICS, selection: 'multiple' } }
export const MultipleItemsHighlighted: Story = {
  args: { items: TOPICS, selection: 'multiple' },
  play: async ({ canvasElement }) => {
    canvasElement
      .querySelector('#menu-target')
      ?.dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: 120, clientY: 120 }),
      )
    await userEvent.hover(
      await within(canvasElement.ownerDocument.body).findByRole('menuitemcheckbox', { name: 'PDF' }),
    )
  },
}
