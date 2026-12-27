import type { Meta, StoryObj } from '@storybook/vue3-vite'
import Fieldset from '#kestrel-admin/components/ui/Fieldset.vue'
import { labelStyle, matrixStyle } from '../../support/states'

const meta = {
  title: 'Admin/UI/Fieldset',
  component: Fieldset,
  args: {
    label: 'Sichtbarkeit',
    hint: 'Legt fest, wer die Seite nach der Veröffentlichung sehen darf.',
    error: null,
    required: false,
  },
  render: (args) => ({
    components: { Fieldset },
    setup: () => ({ args }),
    template: `
      <div style="max-width: 24rem">
        <Fieldset v-slot="f" v-bind="args">
          <label style="display: flex; gap: 0.5rem; align-items: center"><input type="radio" name="visibility" value="public" v-bind="f" /> Öffentlich</label>
          <label style="display: flex; gap: 0.5rem; align-items: center"><input type="radio" name="visibility" value="internal" v-bind="f" /> Nur intern</label>
          <label style="display: flex; gap: 0.5rem; align-items: center"><input type="radio" name="visibility" value="draft" v-bind="f" /> Entwurf</label>
        </Fieldset>
      </div>`,
  }),
} satisfies Meta<typeof Fieldset>

export default meta
type Story = StoryObj<typeof meta>

export const Normal: Story = {}
export const Required: Story = { args: { required: true } }
export const WithError: Story = { args: { error: 'Bitte wählen Sie eine Sichtbarkeit aus.' } }
export const WithWarning: Story = { args: { warning: 'Die Sichtbarkeit steht noch auf intern.' } }
export const LabelOnly: Story = { args: { hint: undefined } }
export const LongText: Story = {
  args: {
    label: 'Sichtbarkeit der Pressemitteilung nach der Veröffentlichung auf der öffentlichen Webseite',
    hint: 'Legt fest, wer die Seite nach der Veröffentlichung sehen darf, und ob sie in Suchmaschinen, Sitemaps und internen Übersichten auftaucht.',
    error:
      'Für Seiten mit geplanter Veröffentlichung muss eine Sichtbarkeit gewählt sein, bevor der Zeitplan gespeichert werden kann.',
  },
}

export const Matrix: Story = {
  render: () => ({
    components: { Fieldset },
    setup: () => ({ matrixStyle, labelStyle }),
    template: `
      <div :style="matrixStyle" style="max-width: 40rem">
        <span :style="labelStyle">normal</span>
        <Fieldset label="Sichtbarkeit">Inhalt</Fieldset>
        <span :style="labelStyle">hint</span>
        <Fieldset label="Sichtbarkeit" hint="Wer darf die Seite sehen?">Inhalt</Fieldset>
        <span :style="labelStyle">required</span>
        <Fieldset label="Sichtbarkeit" required>Inhalt</Fieldset>
        <span :style="labelStyle">error</span>
        <Fieldset label="Sichtbarkeit" hint="Wer darf die Seite sehen?" error="Bitte wählen Sie eine Sichtbarkeit aus.">Inhalt</Fieldset>
      </div>`,
  }),
}
