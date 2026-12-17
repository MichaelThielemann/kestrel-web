import type { Meta, StoryObj } from "@storybook/vue3-vite";
import { ref } from "vue";
import InfoToggle from "#kestrel-admin/components/ui/InfoToggle.vue";
import { forced, forcedOn, labelStyle, matrixStyle } from "../../support/states";

const meta = {
  title: "Admin/UI/InfoToggle",
  component: InfoToggle,
  args: { label: "Hinweis zur Veröffentlichung anzeigen" },
  render: (args) => ({
    components: { InfoToggle },
    setup: () => ({ args, open: ref(false) }),
    template: `
      <div style="max-width: 28rem">
        <InfoToggle v-bind="args" v-model:open="open">
          <template #head><strong>Seite veröffentlichen</strong></template>
          Veröffentlichte Seiten sind sofort öffentlich sichtbar. Eine geplante Veröffentlichung wird zum gewählten Zeitpunkt aktiv.
        </InfoToggle>
      </div>`,
  }),
} satisfies Meta<typeof InfoToggle>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Closed: Story = {};
export const Open: Story = {
  render: (args) => ({
    components: { InfoToggle },
    setup: () => ({ args, open: ref(true) }),
    template: `
      <div style="max-width: 28rem">
        <InfoToggle v-bind="args" v-model:open="open">
          <template #head><strong>Seite veröffentlichen</strong></template>
          Veröffentlichte Seiten sind sofort öffentlich sichtbar. Eine geplante Veröffentlichung wird zum gewählten Zeitpunkt aktiv.
        </InfoToggle>
      </div>`,
  }),
};
export const Hover: Story = { parameters: forcedOn({ hover: [".ui-info-toggle__button"] }) };
export const Pressed: Story = { parameters: forcedOn({ active: [".ui-info-toggle__button"] }) };
export const Focus: Story = { parameters: forced("focusVisible") };
export const LongText: Story = {
  render: (args) => ({
    components: { InfoToggle },
    setup: () => ({ args, open: ref(true) }),
    template: `
      <div style="max-width: 20rem">
        <InfoToggle v-bind="args" v-model:open="open">
          <template #head><strong>Weiterleitungen beim Verschieben und Umbenennen von Seiten</strong></template>
          Wird die Adresse einer veröffentlichten Seite geändert, legt das System automatisch eine Weiterleitung von der alten auf die neue Adresse an, damit bestehende Links und Lesezeichen weiter funktionieren.
        </InfoToggle>
      </div>`,
  }),
};

export const Matrix: Story = {
  parameters: forcedOn({
    hover: ["#it-hover .ui-info-toggle__button"],
    active: ["#it-pressed .ui-info-toggle__button"],
    focusVisible: ["#it-focus .ui-info-toggle__button"],
  }),
  render: () => ({
    components: { InfoToggle },
    setup: () => ({ states: ["closed", "open", "hover", "pressed", "focus"], matrixStyle, labelStyle }),
    template: `
      <div :style="matrixStyle" style="max-width: 40rem">
        <template v-for="state in states" :key="state">
          <span :style="labelStyle">{{ state }}</span>
          <div :id="'it-' + state">
            <InfoToggle :label="'Hinweis ' + state" :open="state === 'open'">
              <template #head><strong>Seite veröffentlichen</strong></template>
              Veröffentlichte Seiten sind sofort sichtbar.
            </InfoToggle>
          </div>
        </template>
      </div>`,
  }),
};
