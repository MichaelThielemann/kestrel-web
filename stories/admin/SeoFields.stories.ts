import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { provide, ref } from 'vue'
import SeoFields from '#kestrel-admin/components/SeoFields.vue'
import { viewOnlyKey } from '#kestrel-admin/composables/useViewOnly'

const answer = (): Promise<Record<string, never>> => Promise.resolve({})

function stubFetch(): void {
  Reflect.set(globalThis, '$fetch', Object.assign(answer, { create: () => answer }))
}

const meta = {
  title: 'Admin/SeoFields',
  component: SeoFields,
  args: {
    value: { title: 'Über uns', description: 'Wer wir sind und woran wir arbeiten.', noindex: false },
    pageTitle: 'Über uns',
    slug: 'ueber-uns',
    locale: 'de',
  },
} satisfies Meta<typeof SeoFields>

export default meta
type Story = StoryObj<typeof meta>

function story(viewOnly: boolean, noindex: boolean): Story {
  return {
    args: { value: { title: 'Über uns', description: 'Wer wir sind und woran wir arbeiten.', noindex } },
    render: (args) => ({
      components: { SeoFields },
      setup() {
        stubFetch()
        provide(viewOnlyKey, ref(viewOnly))
        return { args }
      },
      template: `<SeoFields v-bind="args" />`,
    }),
  }
}

export const Editable: Story = story(false, false)
export const ViewOnlyIndexed: Story = story(true, false)
export const ViewOnlyNoindex: Story = story(true, true)
