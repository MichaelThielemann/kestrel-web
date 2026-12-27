import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { ref } from 'vue'
import Richtext from '#kestrel-admin/components/ui/Richtext.vue'
import { resolveRichtextConfig } from '#kestrel-admin/utils/richtext-options'
import { forcedOn } from '../../support/states'

const CONTENT =
  '<h2>Pressemitteilung 2026</h2><p>Die neue Redaktionsoberfläche ist <strong>ab sofort</strong> verfügbar. Alle Seiten lassen sich <em>direkt im Browser</em> bearbeiten.</p><ul><li>Seiten verwalten</li><li>Medien ersetzen</li><li>Weiterleitungen anlegen</li></ul>'

const meta = {
  title: 'Admin/UI/Richtext',
  component: Richtext,
  args: {
    ariaLabel: 'Seiteninhalt',
    locale: 'de',
    lang: 'de',
    disabled: false,
    readonly: false,
    invalid: false,
    required: false,
  },
  render: (args) => ({
    components: { Richtext },
    setup() {
      const value = ref<string | null>(CONTENT)
      return { args, value }
    },
    template: '<div style="max-width: 44rem"><Richtext v-bind="args" v-model="value" /></div>',
  }),
} satisfies Meta<typeof Richtext>

export default meta
type Story = StoryObj<typeof meta>

function withContent(content: string): Story['render'] {
  return (args) => ({
    components: { Richtext },
    setup() {
      const value = ref<string | null>(content)
      return { args, value }
    },
    template: '<div style="max-width: 44rem"><Richtext v-bind="args" v-model="value" /></div>',
  })
}

export const Normal: Story = {}
export const Hover: Story = { parameters: forcedOn({ hover: ['.ui-richtext'] }) }
export const Focus: Story = {
  parameters: forcedOn({
    focusWithin: ['.ui-richtext'],
    focusVisible: ['.ui-richtext .tiptap'],
    focus: ['.ui-richtext .tiptap'],
  }),
}
export const Empty: Story = { render: withContent('') }
export const Error: Story = { args: { invalid: true } }
export const ReadOnly: Story = { args: { readonly: true } }
export const Disabled: Story = { args: { disabled: true } }
export const LongText: Story = {
  render: withContent(
    Array.from(
      { length: 14 },
      (_, index) =>
        `<p>Absatz ${index + 1}: Unser Team begleitet Sie bei der Veröffentlichung Ihrer Inhalte und achtet darauf, dass jede Seite verständlich und barrierefrei bleibt.</p>`,
    ).join(''),
  ),
}
export const RestrictedFormats: Story = {
  args: { config: resolveRichtextConfig({ headings: [2, 3], formats: ['bold', 'italic', 'bulletList'] }) },
}
export const LossWarning: Story = {
  args: { config: resolveRichtextConfig({ headings: [2], formats: ['italic'] }) },
  render: withContent(
    '<h1>Über uns</h1><p><strong>Fett</strong> und <a href="https://example.test/">ein Link</a></p><ul><li><p>Eintrag</p></li></ul>',
  ),
}
