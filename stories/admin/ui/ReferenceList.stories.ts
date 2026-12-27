import type { Meta, StoryObj } from '@storybook/vue3-vite'
import ReferenceList from '#kestrel-admin/components/ui/ReferenceList.vue'
import { forcedOn } from '../../support/states'

const items = [
  { key: 'about', label: 'Über uns', to: '/pages/about' },
  { key: 'press', label: 'Pressemitteilung 2026', to: '/pages/press-2026', icon: 'newspaper' },
  { key: 'contact', label: 'Kontakt', to: '/pages/contact' },
  { key: 'jobs', label: 'Karriere', to: '/pages/jobs' },
  { key: 'imprint', label: 'Impressum', to: '/pages/imprint' },
]

const meta = {
  title: 'Admin/UI/ReferenceList',
  component: ReferenceList,
  args: { items, label: 'Verwendet in' },
  render: (args) => ({
    components: { ReferenceList },
    setup: () => ({ args }),
    template: '<ReferenceList v-bind="args" />',
  }),
} satisfies Meta<typeof ReferenceList>

export default meta
type Story = StoryObj<typeof meta>

export const Normal: Story = {}
export const Hover: Story = {
  parameters: forcedOn({ hover: '.ui-reference-list__item:nth-child(2) .ui-reference-list__chip' }),
}
export const Pressed: Story = {
  parameters: forcedOn({ active: '.ui-reference-list__item:nth-child(2) .ui-reference-list__chip' }),
}
export const Focus: Story = {
  parameters: forcedOn({ focusVisible: '.ui-reference-list__item:nth-child(2) .ui-reference-list__chip' }),
}
export const WithoutLabel: Story = { args: { label: undefined } }
export const Single: Story = { args: { items: items.slice(0, 1) } }
export const Limited: Story = { args: { limit: 2 } }
export const LimitedWithExtra: Story = { args: { limit: 2, extra: 4 } }
export const LongText: Story = {
  args: {
    items: [
      {
        key: 'long',
        label: 'Pressemitteilung 2026: Jahresrückblick mit allen Standorten, Ansprechpartnern und Terminen',
        to: '/pages/press-2026-review',
      },
      { key: 'short', label: 'Kontakt', to: '/pages/contact' },
    ],
  },
  render: (args) => ({
    components: { ReferenceList },
    setup: () => ({ args }),
    template: '<ReferenceList v-bind="args" style="max-width: 20rem" />',
  }),
}
export const ManyItems: Story = {
  args: {
    items: Array.from({ length: 24 }, (_, i) => ({
      key: `page-${i}`,
      label: `Standortseite ${i + 1}`,
      to: `/pages/standort-${i + 1}`,
    })),
  },
}
