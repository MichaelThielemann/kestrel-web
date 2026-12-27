import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { useEditor } from '@tiptap/vue-3'
import RichtextToolbar from '#kestrel-admin/components/ui/RichtextToolbar.vue'
import { buildRichtextExtensions } from '#kestrel-admin/utils/richtext-extensions'
import { resolveRichtextConfig } from '#kestrel-admin/utils/richtext-options'
import { forcedOn } from '../../support/states'

const CONTENT =
  '<h2>Über uns</h2><p>Wir begleiten Redaktionen bei der <strong>Veröffentlichung</strong> ihrer Seiten.</p>'

const meta = {
  title: 'Admin/UI/RichtextToolbar',
  component: RichtextToolbar,
  args: { editor: undefined, locale: 'de', disabled: false },
  render: (args) => ({
    components: { RichtextToolbar },
    setup() {
      const editor = useEditor({
        content: CONTENT,
        extensions: buildRichtextExtensions(resolveRichtextConfig(undefined)),
      })
      return { args, editor }
    },
    template: '<div style="max-width: 44rem"><RichtextToolbar v-bind="args" :editor="editor" /></div>',
  }),
} satisfies Meta<typeof RichtextToolbar>

export default meta
type Story = StoryObj<typeof meta>

export const Normal: Story = {}
export const Hover: Story = { parameters: forcedOn({ hover: ['.ui-rt-toolbar button[aria-label="Fett"]'] }) }
export const Pressed: Story = { parameters: forcedOn({ active: ['.ui-rt-toolbar button[aria-label="Fett"]'] }) }
export const Focus: Story = { parameters: forcedOn({ focusVisible: ['.ui-rt-toolbar button[aria-label="Fett"]'] }) }
export const Disabled: Story = { args: { disabled: true } }
export const RestrictedFormats: Story = {
  args: { config: resolveRichtextConfig({ headings: [2, 3], formats: ['bold', 'italic', 'bulletList'] }) },
}
