import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { expect, userEvent, within } from 'storybook/test'
import EditorStatus from '#kestrel-admin/components/EditorStatus.vue'
import { useToast } from '#kestrel-admin/composables/useToast'
import type { DeliveryEntry } from '#kestrel-admin/types/api'
import { labelStyle, matrixStyle } from '../support/states'

function entry(over: Partial<DeliveryEntry> = {}): DeliveryEntry {
  return {
    type: 'pages',
    docId: 'p1',
    locale: 'de',
    state: 'live',
    path: '/ueber-uns',
    error: null,
    publishedAt: 1_766_000_000_000,
    stale: false,
    staleSince: null,
    staleFailed: false,
    staleError: null,
    dependencies: 12,
    withheld: null,
    ...over,
  }
}

const failed = entry({
  state: 'error',
  publishedAt: null,
  error: 'render failed for run 3f2a9c1e-5b7d-4e8a-9c3b-1a2b3c4d5e6f',
})

const workflow = { field: 'status', draft: 'draft', done: 'done', live: 'live' }
const delivery = { deliveryEnabled: true, locale: 'de', workflow, status: 'live' }

const meta = {
  title: 'Admin/EditorStatus',
  component: EditorStatus,
  args: { dirty: false, saving: false, workflow, status: 'live' },
  render: (args) => ({
    components: { EditorStatus },
    setup: () => ({ args }),
    template: '<EditorStatus v-bind="args" />',
  }),
} satisfies Meta<typeof EditorStatus>

export default meta
type Story = StoryObj<typeof meta>

export const Saved: Story = { args: { status: undefined, workflow: undefined } }
export const SavedTwoMinutesAgo: Story = { args: { savedAt: Date.now() - 130_000 } }
export const Published: Story = {}
export const Draft: Story = { args: { status: 'draft' } }
export const Finished: Story = { args: { status: 'done' } }
export const Unsaved: Story = { args: { dirty: true } }
export const Saving: Story = { args: { dirty: true, saving: true } }

export const LiveOnline: Story = { args: { ...delivery, delivery: [entry()] } }
export const LiveError: Story = { args: { ...delivery, delivery: [failed] } }
export const LiveRenderProblems: Story = {
  args: {
    ...delivery,
    delivery: [
      entry({
        state: 'error',
        error:
          'renderer/nuxt: /ueber-uns rendered without 3 part(s) of the page (blocks that threw or have no component in app/blocks/); the server log names them',
      }),
    ],
  },
}
export const LiveNotLive: Story = { args: { ...delivery, delivery: [entry({ state: 'draft' })] } }
export const LiveWaiting: Story = { args: { ...delivery, delivery: [entry()], deliveryWait: 'pending' } }
export const LiveLoading: Story = { args: { ...delivery, delivery: [], deliveryLoading: true } }
export const LiveUnknown: Story = { args: { ...delivery, delivery: [] } }

const openEntry =
  (name: RegExp) =>
  async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name }))
    await expect(await within(canvasElement.ownerDocument.body).findByRole('dialog')).toBeInTheDocument()
  }

export const OpenSaved: Story = { play: openEntry(/Veröffentlicht|Published|Saved|Gespeichert/) }
export const OpenLive: Story = { args: { ...delivery, delivery: [entry()] }, play: openEntry(/^(Live)/) }
export const OpenError: Story = { args: { ...delivery, delivery: [failed] }, play: openEntry(/^(Fehler|Error)/) }
export const OpenRenderProblems: Story = {
  args: {
    ...delivery,
    delivery: [
      entry({
        state: 'error',
        error:
          'renderer/nuxt: /ueber-uns rendered without 3 part(s) of the page (blocks that threw or have no component in app/blocks/); the server log names them',
      }),
    ],
  },
  play: openEntry(/^(Fehler|Error)/),
}

const staleFailed = entry({ staleFailed: true, staleError: 'renderer/nuxt: render timed out (run 3f9a2c7b1e04)' })
export const OpenStaleFailed: Story = {
  args: { ...delivery, delivery: [staleFailed] },
  play: openEntry(/^(Neu-Rendern fehlgeschlagen|Re-render failed)/),
}
export const OpenOverdue: Story = {
  args: { ...delivery, delivery: [entry()], deliveryWait: 'overdue' },
  play: openEntry(/^(Wartet|Waiting)/),
}

function clipboardStory(writeText: () => Promise<void>): Story {
  return {
    args: { ...delivery, delivery: [failed] },
    render: (args) => ({
      components: { EditorStatus },
      setup() {
        useToast().clear()
        Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
        return { args }
      },
      template: `<div><EditorStatus v-bind="args" /><KestrelUiToasts /></div>`,
    }),
    play: async ({ canvasElement }) => {
      await openEntry(/^(Fehler|Error)/)({ canvasElement })
      await userEvent.click(
        await within(canvasElement.ownerDocument.body).findByRole('button', {
          name: /Support-Referenz kopieren|Copy support reference/,
        }),
      )
    },
  }
}

export const CopyReferenceCopied: Story = clipboardStory(() => Promise.resolve())
export const CopyReferenceFailed: Story = clipboardStory(() => Promise.reject(new Error('denied')))

export const LiveMatrix: Story = {
  render: () => ({
    components: { EditorStatus },
    setup: () => ({ matrixStyle, labelStyle, delivery, failed, entry }),
    template: `<div :style="matrixStyle">
      <span :style="labelStyle">live</span><EditorStatus :dirty="false" v-bind="delivery" :delivery="[entry()]" />
      <span :style="labelStyle">not live</span><EditorStatus :dirty="false" v-bind="delivery" :delivery="[entry({ state: 'draft' })]" />
      <span :style="labelStyle">error</span><EditorStatus :dirty="false" v-bind="delivery" :delivery="[failed]" />
      <span :style="labelStyle">waiting</span><EditorStatus :dirty="false" v-bind="delivery" :delivery="[entry()]" deliveryWait="pending" />
      <span :style="labelStyle">loading</span><EditorStatus :dirty="false" v-bind="delivery" :delivery="[]" :deliveryLoading="true" />
      <span :style="labelStyle">unknown</span><EditorStatus :dirty="false" v-bind="delivery" :delivery="[]" />
    </div>`,
  }),
}

export const Matrix: Story = {
  render: () => ({
    components: { EditorStatus },
    setup: () => ({ matrixStyle, labelStyle, workflow }),
    template: `<div :style="matrixStyle">
      <span :style="labelStyle">saved</span><EditorStatus :dirty="false" />
      <span :style="labelStyle">published</span><EditorStatus :dirty="false" :workflow="workflow" status="live" />
      <span :style="labelStyle">draft</span><EditorStatus :dirty="false" :workflow="workflow" status="draft" />
      <span :style="labelStyle">finished</span><EditorStatus :dirty="false" :workflow="workflow" status="done" />
      <span :style="labelStyle">unsaved</span><EditorStatus :dirty="true" />
      <span :style="labelStyle">saving</span><EditorStatus :dirty="true" :saving="true" />
    </div>`,
  }),
}
