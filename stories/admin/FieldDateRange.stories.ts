import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { userEvent } from 'storybook/test'
import { provide, ref } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import FieldDateRange from '#kestrel-admin/components/field/DateRange.vue'
import { viewOnlyKey } from '#kestrel-admin/composables/useViewOnly'
import { useRuntimeConfig } from '../../.storybook/nuxt-stubs'

const meta = {
  title: 'Admin/Fields/DateRange',
  component: FieldDateRange,
} satisfies Meta<typeof FieldDateRange>

export default meta
type Story = StoryObj<typeof meta>

const berlin = (month: number, day: number, hour: number, minute: number): number =>
  Date.UTC(2026, month - 1, day, hour - 1, minute)

interface Options {
  mode: 'date' | 'datetime' | 'time'
  label: string
  value: unknown
  error?: string
  disabled?: boolean
  viewOnly?: boolean
  hint?: string
  open?: string
}

function story({ mode, label, value, error, disabled, viewOnly, hint, open }: Options): Story {
  return {
    beforeEach: () => {
      Reflect.set(useRuntimeConfig().public, 'kestrelTimeZone', 'Europe/Berlin')
    },
    args: {
      field: boundaryCast<FieldDef>({ type: 'dateRange', label, options: { mode } }, 'json'),
      name: label,
      locale: 'de',
      error,
      disabled,
      hint,
    },
    render: (args) => ({
      components: { FieldDateRange },
      setup: () => {
        provide(viewOnlyKey, ref(viewOnly === true))
        return { args, model: ref<unknown>(value) }
      },
      template: '<div style="width: 288px"><FieldDateRange v-bind="args" v-model="model" /></div>',
    }),
    play: ({ canvasElement }) => {
      if (open) canvasElement.querySelector<HTMLElement>(open)?.click()
    },
  }
}

const PERIOD = { from: berlin(11, 24, 9, 0), to: berlin(11, 28, 18, 0) }
const OPENING = { from: '09:00', to: '17:30' }

export const Dates: Story = story({
  mode: 'date',
  label: 'Promo',
  value: { from: Date.UTC(2026, 10, 23, 23), to: Date.UTC(2026, 10, 28, 12) },
})
export const DatesOpen: Story = story({
  mode: 'date',
  label: 'Promo',
  value: { from: Date.UTC(2026, 10, 23, 23), to: Date.UTC(2026, 10, 28, 12) },
  open: '.ui-datepicker__trigger',
})
export const DatesEmpty: Story = story({ mode: 'date', label: 'Promo', value: null })
export const DatesWithHint: Story = story({
  mode: 'date',
  label: 'Promo',
  value: null,
  hint: 'Both days count. / Beide Tage zählen.',
})
export const DateTimes: Story = story({ mode: 'datetime', label: 'Event', value: PERIOD })
export const DateTimesHalfEnd: Story = {
  ...story({ mode: 'datetime', label: 'Event', value: PERIOD }),
  play: async ({ canvasElement }) => {
    const last = [...canvasElement.querySelectorAll<HTMLInputElement>('.ui-datepicker__clock input')].at(-1)
    if (!last) return
    await userEvent.clear(last)
    await userEvent.tab()
  },
}
export const Times: Story = story({ mode: 'time', label: 'Slot', value: OPENING })
export const TimesOrderError: Story = story({
  mode: 'time',
  label: 'Slot',
  value: { from: '17:30', to: '09:00' },
  error: 'The end is before the start. / Das Ende liegt vor dem Beginn.',
})
export const DatesError: Story = story({
  mode: 'date',
  label: 'Promo',
  value: { from: Date.UTC(2026, 10, 28, 12), to: Date.UTC(2026, 10, 23, 23) },
  error: 'The end is before the start. / Das Ende liegt vor dem Beginn.',
})
export const DatesDisabled: Story = story({
  mode: 'date',
  label: 'Promo',
  value: { from: Date.UTC(2026, 10, 23, 23), to: Date.UTC(2026, 10, 28, 12) },
  disabled: true,
})
export const DatesViewOnly: Story = story({
  mode: 'date',
  label: 'Promo',
  value: { from: Date.UTC(2026, 10, 23, 23), to: Date.UTC(2026, 10, 28, 12) },
  viewOnly: true,
})
