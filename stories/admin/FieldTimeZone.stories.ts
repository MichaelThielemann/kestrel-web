import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { userEvent } from 'storybook/test'
import { provide, ref } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import FieldTimeZone from '#kestrel-admin/components/field/TimeZone.vue'
import FieldLayout from '#kestrel-admin/components/field/Layout.vue'
import { viewOnlyKey } from '#kestrel-admin/composables/useViewOnly'
import { useRuntimeConfig } from '../../.storybook/nuxt-stubs'

const meta = {
  title: 'Admin/Fields/TimeZone',
  component: FieldTimeZone,
} satisfies Meta<typeof FieldTimeZone>

export default meta
type Story = StoryObj<typeof meta>

interface Options {
  value: unknown
  required?: boolean
  error?: string
  viewOnly?: boolean
  search?: string
}

function story({ value, required, error, viewOnly, search }: Options): Story {
  return {
    beforeEach: () => {
      Reflect.set(useRuntimeConfig().public, 'kestrelTimeZone', 'Europe/Berlin')
    },
    args: {
      field: boundaryCast<FieldDef>({ type: 'timeZone', label: 'Zeitzone', required }, 'json'),
      name: 'Zeitzone',
      locale: 'de',
      error,
    },
    render: (args) => ({
      components: { FieldTimeZone },
      setup: () => {
        provide(viewOnlyKey, ref(viewOnly === true))
        return { args, model: ref<unknown>(value) }
      },
      template: '<div style="width: 288px"><FieldTimeZone v-bind="args" v-model="model" /></div>',
    }),
    play: async ({ canvasElement }) => {
      if (search === undefined) return
      const input = canvasElement.querySelector<HTMLInputElement>('input')
      if (input) await userEvent.type(input, search)
    },
  }
}

export const SiteZone: Story = story({ value: null })
export const Chosen: Story = story({ value: 'Asia/Tokyo' })
export const Searching: Story = story({ value: null, search: 'new' })
export const RequiredEmpty: Story = story({ value: null, required: true })
export const RequiredError: Story = story({
  value: null,
  required: true,
  error: 'This field is required. / Dieses Feld ist erforderlich.',
})
export const UnknownZone: Story = story({ value: 'Mars/Olympus_Mons' })
export const ViewOnly: Story = story({ value: 'Asia/Tokyo', viewOnly: true })

const FORM_FIELDS = boundaryCast<Record<string, FieldDef>>(
  {
    title: { type: 'text', label: 'Titel' },
    starts: { type: 'datetime', label: 'Beginn', options: { precision: 'datetime', zoneField: 'zone' } },
    zone: { type: 'timeZone', label: 'Zeitzone', required: true },
  },
  'json',
)

function form(zone: unknown, site = 'Europe/Berlin'): Story {
  return {
    args: { field: FORM_FIELDS.zone!, name: 'Zeitzone', locale: 'de' },
    beforeEach: () => {
      Reflect.set(useRuntimeConfig().public, 'kestrelTimeZone', site)
    },
    render: () => ({
      components: { FieldLayout },
      setup: () => {
        const values = ref<Record<string, unknown>>({ title: 'Sommerfest', starts: Date.UTC(2026, 6, 1, 17, 30), zone })
        const update = (name: string, value: unknown) => {
          values.value = { ...values.value, [name]: value }
        }
        return { fields: FORM_FIELDS, values, update }
      },
      template:
        '<div style="width: 288px"><FieldLayout :fields="fields" :values="values" :errors="{}" locale="de" @update="update" /></div>',
    }),
  }
}

export const DateWithZone: Story = form('Asia/Tokyo')
export const DateWithoutRequiredZone: Story = form(null)
export const DateWithoutSiteZone: Story = form(null, '')
export const DateWithoutSiteZoneChosen: Story = form('Asia/Tokyo', '')
