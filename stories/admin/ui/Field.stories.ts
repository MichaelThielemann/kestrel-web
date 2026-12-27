import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { ref } from 'vue'
import Field from '#kestrel-admin/components/ui/Field.vue'
import TextInput from '#kestrel-admin/components/ui/TextInput.vue'
import { labelStyle, matrixStyle } from '../../support/states'

const meta = {
  title: 'Admin/UI/Field',
  component: Field,
  args: {
    label: 'Seitentitel',
    hint: 'Der Titel erscheint im Browsertab und in Suchergebnissen.',
    error: null,
    required: false,
  },
  render: (args) => ({
    components: { Field, TextInput },
    setup: () => ({ args, value: ref('Über uns') }),
    template: `
      <div style="max-width: 24rem">
        <Field v-slot="f" v-bind="args">
          <TextInput v-model="value" v-bind="f" />
        </Field>
      </div>`,
  }),
} satisfies Meta<typeof Field>

export default meta
type Story = StoryObj<typeof meta>

export const Normal: Story = {}
export const Required: Story = { args: { required: true } }
export const WithError: Story = { args: { error: 'Bitte geben Sie einen Titel ein.' } }
export const WithWarning: Story = { args: { warning: 'Über 60 Zeichen. Suchmaschinen kürzen den Titel.' } }
export const WithNote: Story = { args: { note: 'Leerzeichen am Rand entfernt.' } }
export const WithNoteAndFix: Story = {
  args: { note: { message: 'Nicht übernommen: Bild.', fix: 'Bilder über die Mediathek in ein Bildfeld einfügen.' } },
}
export const WithErrorAndNote: Story = {
  args: { error: 'Dieser Titel ist bereits vergeben.', note: 'Leerzeichen am Rand entfernt.' },
}
export const ErrorWithoutHint: Story = { args: { hint: undefined, error: 'Dieser Titel ist bereits vergeben.' } }
export const LabelOnly: Story = { args: { hint: undefined } }
export const LongText: Story = {
  args: {
    label: 'Titel der Pressemitteilung zur Einführung der neuen Veröffentlichungsabläufe',
    hint: 'Der Titel erscheint im Browsertab, in Suchergebnissen und beim Teilen der Seite in sozialen Netzwerken und sollte deshalb aussagekräftig bleiben.',
    error:
      'Der Titel ist zu lang: Bitte kürzen Sie ihn auf höchstens 70 Zeichen, damit er in Suchergebnissen nicht abgeschnitten wird.',
  },
}

export const Matrix: Story = {
  render: () => ({
    components: { Field, TextInput },
    setup: () => ({ matrixStyle, labelStyle }),
    template: `
      <div :style="matrixStyle" style="max-width: 40rem">
        <span :style="labelStyle">normal</span>
        <Field v-slot="f" label="Seitentitel"><TextInput model-value="Über uns" v-bind="f" /></Field>
        <span :style="labelStyle">hint</span>
        <Field v-slot="f" label="Seitentitel" hint="Erscheint im Browsertab."><TextInput model-value="Über uns" v-bind="f" /></Field>
        <span :style="labelStyle">required</span>
        <Field v-slot="f" label="Seitentitel" required><TextInput model-value="Über uns" v-bind="f" /></Field>
        <span :style="labelStyle">error</span>
        <Field v-slot="f" label="Seitentitel" hint="Erscheint im Browsertab." error="Bitte geben Sie einen Titel ein."><TextInput model-value="" v-bind="f" /></Field>
        <span :style="labelStyle">warning</span>
        <Field v-slot="f" label="Seitentitel" warning="Über 60 Zeichen. Suchmaschinen kürzen den Titel."><TextInput model-value="Über uns" v-bind="f" /></Field>
        <span :style="labelStyle">note</span>
        <Field v-slot="f" label="Seitentitel" note="Leerzeichen am Rand entfernt."><TextInput model-value="Über uns" v-bind="f" /></Field>
      </div>`,
  }),
}
