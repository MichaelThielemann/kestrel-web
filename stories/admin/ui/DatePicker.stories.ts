import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { ref } from 'vue'
import { userEvent } from 'storybook/test'
import DatePicker from '#kestrel-admin/components/ui/DatePicker.vue'
import Field from '#kestrel-admin/components/ui/Field.vue'
import { forced, forcedOn, labelStyle, matrixStyle } from '../../support/states'

const meta = {
  title: 'Admin/UI/DatePicker',
  component: DatePicker,
  args: {
    precision: 'datetime',
    disabled: false,
    ariaLabel: 'Veröffentlichungsdatum',
    invalid: false,
    warning: false,
    required: false,
  },
  argTypes: {
    precision: { control: 'inline-radio', options: ['date', 'datetime'] },
  },
  render: (args) => ({
    components: { DatePicker },
    setup: () => ({ args, value: ref<string | null>('2026-12-17T09:30') }),
    template: '<div style="max-width: 20rem"><DatePicker v-bind="args" v-model="value" /></div>',
  }),
} satisfies Meta<typeof DatePicker>

export default meta
type Story = StoryObj<typeof meta>

export const Normal: Story = {}
export const Empty: Story = {
  render: (args) => ({
    components: { DatePicker },
    setup: () => ({ args, value: ref<string | null>(null) }),
    template: '<div style="max-width: 20rem"><DatePicker v-bind="args" v-model="value" /></div>',
  }),
}
export const DateOnly: Story = {
  args: { precision: 'date' },
  render: (args) => ({
    components: { DatePicker },
    setup: () => ({ args, value: ref<string | null>('2026-12-17') }),
    template: '<div style="max-width: 20rem"><DatePicker v-bind="args" v-model="value" /></div>',
  }),
}
export const NoSuchDay: Story = {
  args: {
    precision: 'date',
    locale: 'de',
    held: { date: null, typed: { day: '29', month: '02', year: '2027' }, time: null, rejected: null },
  },
}
export const Open: Story = {
  play: ({ canvasElement }) => {
    canvasElement.querySelector<HTMLElement>('.ui-datepicker__trigger')?.click()
  },
}
export const OpenDateOnly: Story = {
  args: { precision: 'date' },
  render: (args) => ({
    components: { DatePicker },
    setup: () => ({ args, value: ref<string | null>('2026-12-17') }),
    template: '<div style="max-width: 20rem"><DatePicker v-bind="args" v-model="value" /></div>',
  }),
  play: ({ canvasElement }) => {
    canvasElement.querySelector<HTMLElement>('.ui-datepicker__trigger')?.click()
  },
}
export const OpenEmpty: Story = {
  render: (args) => ({
    components: { DatePicker },
    setup: () => ({ args, value: ref<string | null>(null) }),
    template: '<div style="max-width: 20rem"><DatePicker v-bind="args" v-model="value" /></div>',
  }),
  play: ({ canvasElement }) => {
    canvasElement.querySelector<HTMLElement>('.ui-datepicker__trigger')?.click()
  },
}
export const Hover: Story = { parameters: forcedOn({ hover: ['.ui-datepicker__field'] }) }
export const Pressed: Story = { parameters: forcedOn({ active: ['.ui-datepicker__trigger'] }) }
export const Focus: Story = { parameters: forced('focusVisible') }
export const FocusTime: Story = { parameters: forcedOn({ focusVisible: ['.ui-datepicker__clock .ui-time__input'] }) }
export const Disabled: Story = { args: { disabled: true } }
export const Invalid: Story = { args: { invalid: true } }
export const ReadOnly: Story = { args: { readonly: true } }
export const ReadOnlyDateOnly: Story = {
  args: { precision: 'date', readonly: true },
  render: (args) => ({
    components: { DatePicker },
    setup: () => ({ args, value: ref<string | null>('2026-12-17') }),
    template: '<div style="max-width: 20rem"><DatePicker v-bind="args" v-model="value" /></div>',
  }),
}
export const TimeMissing: Story = {
  render: (args) => ({
    components: { DatePicker },
    setup: () => ({ args, value: ref<string | null>(null) }),
    template: '<div style="max-width: 20rem"><DatePicker v-bind="args" v-model="value" /></div>',
  }),
  play: async ({ canvasElement }) => {
    for (const [part, digits] of [
      ['day', '17'],
      ['month', '12'],
      ['year', '2026'],
    ] as const) {
      const segment = canvasElement.querySelector<HTMLElement>(`[data-date-part="${part}"]`)
      if (segment) await userEvent.type(segment, digits)
    }
  },
}
export const DateMissing: Story = {
  render: (args) => ({
    components: { DatePicker },
    setup: () => ({ args, value: ref<string | null>(null) }),
    template: '<div style="max-width: 20rem"><DatePicker v-bind="args" v-model="value" /></div>',
  }),
  play: async ({ canvasElement }) => {
    const time = canvasElement.querySelector<HTMLElement>('.ui-datepicker__clock input')
    if (time) await userEvent.type(time, '0930{Tab}')
  },
}
export const Warning: Story = {
  render: (args) => ({
    components: { DatePicker, Field },
    setup: () => ({ args, value: ref<string | null>('2024-03-05T09:30') }),
    template: `
      <div style="max-width: 24rem">
        <Field v-slot="f" label="Veröffentlichung" warning="Das Datum liegt in der Vergangenheit.">
          <DatePicker v-bind="args" v-model="value" :warning="f.class === 'is-warning'" :describedby="f['aria-describedby']" />
        </Field>
      </div>`,
  }),
}

const STATES = ['normal', 'hover', 'pressed', 'focus', 'readonly', 'error', 'warning', 'disabled'] as const

export const Matrix: Story = {
  parameters: forcedOn({
    hover: ['#dp-hover .ui-datepicker__field'],
    active: ['#dp-pressed .ui-datepicker__trigger'],
    focusVisible: ['#dp-focus .ui-datepicker__trigger'],
  }),
  render: () => ({
    components: { DatePicker },
    setup: () => ({ states: STATES, matrixStyle, labelStyle }),
    template: `
      <div :style="matrixStyle">
        <template v-for="state in states" :key="state">
          <span :style="labelStyle">{{ state }}</span>
          <div :id="'dp-' + state" style="max-width: 20rem">
            <DatePicker
              model-value="2026-12-17T09:30"
              :aria-label="'Veröffentlichungsdatum ' + state"
              :invalid="state === 'error'"
              :warning="state === 'warning'"
              :readonly="state === 'readonly'"
              :disabled="state === 'disabled'"
            />
          </div>
        </template>
      </div>`,
  }),
}
