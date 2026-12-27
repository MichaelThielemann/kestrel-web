import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { ref } from 'vue'
import CropFrame from '#kestrel-admin/components/ui/CropFrame.vue'
import type { MediaRect } from '#kestrel-admin/types/api'
import { forcedOn } from '../../support/states'

const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1200" viewBox="0 0 1600 1200"><defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9ec5e8"/><stop offset="1" stop-color="#f3dcc0"/></linearGradient></defs><rect width="1600" height="1200" fill="url(#s)"/><circle cx="1150" cy="380" r="110" fill="#fff4cf"/><path d="M0 820 L420 480 L760 760 L1100 520 L1600 900 L1600 1200 L0 1200 Z" fill="#4f7a69"/><path d="M0 980 L500 780 L980 960 L1600 800 L1600 1200 L0 1200 Z" fill="#2f5545"/></svg>'
const SRC = `data:image/svg+xml,${encodeURIComponent(SVG)}`

const meta = {
  title: 'Admin/UI/CropFrame',
  component: CropFrame,
  args: {
    src: SRC,
    alt: 'Berglandschaft bei Sonnenuntergang',
    label: 'Ausschnitt 16:9',
    ratio: '16:9',
    width: 1600,
    height: 1200,
    focus: null,
    snap: true,
    disabled: false,
  },
  render: (args) => ({
    components: { CropFrame },
    setup() {
      const crop = ref<MediaRect | null>(null)
      return { args, crop }
    },
    template: '<div style="max-width: 36rem"><CropFrame v-bind="args" v-model="crop" /></div>',
  }),
} satisfies Meta<typeof CropFrame>

export default meta
type Story = StoryObj<typeof meta>

function withCrop(initial: MediaRect | null, extra: { help?: boolean } = {}): Story['render'] {
  return (args) => ({
    components: { CropFrame },
    setup() {
      const crop = ref<MediaRect | null>(initial)
      const help = ref(extra.help ?? false)
      return { args, crop, help }
    },
    template: '<div style="max-width: 36rem"><CropFrame v-bind="args" v-model="crop" v-model:help="help" /></div>',
  })
}

export const Normal: Story = {}
export const WithCrop: Story = { render: withCrop({ x: 0.1, y: 0.15, w: 0.6, h: 0.6 }) }
export const WithFocus: Story = { args: { focus: { x: 0.65, y: 0.25, w: 0.1, h: 0.1 } } }
export const Square: Story = { args: { ratio: '1:1', label: 'Ausschnitt 1:1' } }
export const Portrait: Story = { args: { ratio: '3:4', label: 'Ausschnitt 3:4' } }
export const Hover: Story = { parameters: forcedOn({ hover: ['.ui-crop-frame'] }) }
export const Focus: Story = { parameters: forcedOn({ focusWithin: ['.ui-crop-frame'] }) }
export const HelpOpen: Story = { render: withCrop(null, { help: true }) }
export const NoSnap: Story = { args: { snap: false } }
export const Disabled: Story = { args: { disabled: true } }
