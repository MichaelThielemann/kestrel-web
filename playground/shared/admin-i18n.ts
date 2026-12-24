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
    "presence.notice_one": "{names} a aussi cette entrée ouverte.",
    "presence.notice_other": "{names} ont aussi cette entrée ouverte.",
    "workingCopy.word.saved": "Modifications non publiées",
    "workingCopy.word.unsaved": "Enregistrer ne publie pas",
    "lang.label": "Langue",
  },
});
