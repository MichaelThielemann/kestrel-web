import { defineAdminI18n } from "#kestrel-admin/i18n/define";

export default defineAdminI18n({
  en: { "nav.dashboard": "Overview", "field.type.color": "Colour" },
  de: { "field.type.color": "Farbe" },
  fr: {
    "nav.dashboard": "Aperçu",
    "common.save": "Enregistrer",
    "common.cancel": "Annuler",
    "editorStatus.details": "Détails de l’état",
    "editorStatus.word.saving": "Enregistrement…",
    "editorStatus.word.saved": "Enregistré",
    "workingCopy.word.saved": "Modifications non publiées",
    "lang.label": "Langue",
  },
});
