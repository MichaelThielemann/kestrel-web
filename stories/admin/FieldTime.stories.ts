import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { provide, ref } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import FieldTime from '#kestrel-admin/components/field/Time.vue'
import { viewOnlyKey } from '#kestrel-admin/composables/useViewOnly'

const meta = {
  title: 'Admin/Fields/Time',
  component: FieldTime,
} satisfies Meta<typeof FieldTime>

export default meta
type Story = StoryObj<typeof meta>

interface Options {
  label: string
  value: unknown
  step?: number
  error?: string
  disabled?: boolean
  viewOnly?: boolean
  open?: boolean
}

function story({ label, value, step, error, disabled, viewOnly, open }: Options): Story {
  return {
    args: {
      field: boundaryCast<FieldDef>(
        { type: 'time', label, ...(step === undefined ? {} : { options: { step } }) },
        'json',
      ),
      name: label,
      locale: 'de',
      error,
      disabled,
    },
    render: (args) => ({
      components: { FieldTime },
      setup: () => {
        provide(viewOnlyKey, ref(viewOnly === true))
        return { args, model: ref<unknown>(value) }
      },
      template: '<div style="width: 288px"><FieldTime v-bind="args" v-model="model" /></div>',
    }),
    play: ({ canvasElement }) => {
      if (open) canvasElement.querySelector<HTMLElement>('.ui-time__toggle')?.click()
    },
  }
}

export const Filled: Story = story({ label: 'Einlass', value: '19:30' })
export const Empty: Story = story({ label: 'Einlass', value: null })
export const ListOpen: Story = story({ label: 'Einlass', value: '19:30', step: 15, open: true })
export const Invalid: Story = story({
  label: 'Einlass',
  value: '25:00',
  error: 'Enter a time of day such as 09:30. / Geben Sie eine Uhrzeit wie 09:30 ein.',
})
export const Disabled: Story = story({ label: 'Einlass', value: '19:30', disabled: true })
export const ViewOnly: Story = story({ label: 'Einlass', value: '19:30', viewOnly: true })
