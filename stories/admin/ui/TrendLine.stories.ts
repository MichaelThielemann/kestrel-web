import type { Meta, StoryObj } from '@storybook/vue3-vite'
import TrendKey from '#kestrel-admin/components/ui/TrendKey.vue'
import TrendLine from '#kestrel-admin/components/ui/TrendLine.vue'

const MINUTE = 60_000
const values = [212, 218, 231, 226, 240, 262, 281, 274, 266, 290, 311, 324, 318, 335, 352, 361, 348, 366, 381, 372]
const points = values.map((value, i) => ({ from: i * MINUTE, at: (i + 1) * MINUTE, value }))
const withGap = points.filter((_, i) => i < 8 || i > 11)

const meta = {
  title: 'Admin/UI/Trend line',
  component: TrendLine,
  args: {
    label: 'Speicher',
    summary: '14:00 bis 14:20, zuletzt 372 MB, Höchstwert 381 MB, Warnwert 435 MB, Speichergrenze 512 MB',
    from: 0,
    to: 20 * MINUTE,
    top: 512,
    points,
    bound: { value: 435, label: '435 MB' },
    limit: { value: 512, label: '512 MB' },
    ticks: { top: '512 MB', bottom: '0', start: '14:00', end: '14:20' },
  },
  render: (args) => ({
    components: { TrendKey, TrendLine },
    setup: () => ({ args }),
    template: `<div style="max-width: 30rem"><TrendLine v-bind="args" /><TrendKey kind="bound">Warnwert</TrendKey><TrendKey v-if="args.limit" kind="limit">Speichergrenze</TrendKey><TrendKey v-if="args.gaps" kind="gap">Keine Messung, zusammen 4 Min.</TrendKey></div>`,
  }),
} satisfies Meta<typeof TrendLine>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const WithGap: Story = { args: { points: withGap, gaps: [{ from: 8 * MINUTE, to: 12 * MINUTE }] } }
export const WithoutBound: Story = {
  args: {
    bound: undefined,
    limit: undefined,
    top: 420,
    ticks: { top: '420 MB', bottom: '0', start: '14:00', end: '14:20' },
  },
}
