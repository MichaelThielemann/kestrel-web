import { defineAdminI18n } from "#kestrel-admin/i18n/define";

export default defineAdminI18n({
  en: { "nav.dashboard": "Overview", "field.type.color": "Colour" },
  de: { "field.type.color": "Farbe" },
  fr: {
    "nav.dashboard": "Aperçu",
    "common.save": "Enregistrer",
    "common.cancel": "Annuler",
    "editorStatus.details": "État de l’enregistrement",
    "editorStatus.word.saving": "Enregistrement…",
    "editorStatus.word.saved": "Enregistré",
    "presence.notice_one": "{names} modifie cette entrée en ce moment. Si vous modifiez tous deux le même champ, vous choisissez à l’enregistrement la version conservée.",
    "presence.notice_other": "{names} modifient cette entrée en ce moment. Si vous modifiez le même champ, vous choisissez à l’enregistrement la version conservée.",
    "lang.label": "Langue",
  },
});
