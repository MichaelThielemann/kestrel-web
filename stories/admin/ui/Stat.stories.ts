import type { Meta, StoryObj } from "@storybook/vue3-vite";
import Stat from "#kestrel-admin/components/ui/Stat.vue";
import StatStrip from "#kestrel-admin/components/ui/StatStrip.vue";

const meta = {
  title: "Admin/UI/Stat strip",
  component: StatStrip,
  render: () => ({
    components: { Stat, StatStrip },
    template: `<StatStrip label="Inhalte im Überblick">
      <Stat label="Seiten" :value="248" />
      <Stat label="Mediathek" :value="3482" />
      <Stat label="Startseite" value="Einzeleintrag" plain />
      <Stat label="Beiträge" :value="null" error="Anzahl nicht verfügbar" />
      <Stat label="Wartezeit" value="5 Sek." warning="7 abgebrochen" />
      <Stat label="Letztes Rendering" value="vor 12 Min" hint="3 Seiten in 4 s" />
    </StatStrip>`,
  }),
} satisfies Meta<typeof StatStrip>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
