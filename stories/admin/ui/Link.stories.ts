import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { forced } from '../../support/states'

const meta = {
  title: 'Admin/UI/Link',
  render: () => ({
    template:
      '<p style="margin: 0">Mehr dazu in der <a href="#docs">Dokumentation der Seitentypen</a> und im <a href="#help">Hilfebereich</a>.</p>',
  }),
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

export const Normal: Story = {}
export const Hover: Story = { parameters: forced('hover') }
export const Pressed: Story = { parameters: forced('active') }
export const Focus: Story = { parameters: forced('focusVisible') }
export const Visited: Story = { parameters: forced('visited') }
export const Disabled: Story = {
  render: () => ({
    template:
      '<p style="margin: 0">Dieser Link ist <a href="#none" aria-disabled="true" tabindex="-1" role="link">gerade nicht verfügbar</a>.</p>',
  }),
}
