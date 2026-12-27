import { defineCollectionsUi, presetCollectionsUi } from '#kestrel/collections-ui'
import { inputsUi, withInputs } from './inputs'
import { contentTypes, features, reviewWorkflow } from './model'

const BLOCKS_FIELD = 'body'
const SEO_FIELD = 'seo'

export default defineCollectionsUi(
  {
    ...presetCollectionsUi({ features, collections: contentTypes }),
    pages: {
      label: {
        singular: { en: 'Page', de: 'Seite' },
        plural: { en: 'Pages', de: 'Seiten' },
        new: { en: 'New page', de: 'Neue Seite' },
      },
      icon: 'file-text',
      editor: 'blocks',
      fieldLayout: [
        { kind: 'row', fields: ['title'], tracks: [1] },
        { kind: 'row', fields: ['parent'], tracks: [1] },
        { kind: 'row', fields: ['slug', 'status'], tracks: [2, 1] },
        { kind: 'row', fields: ['accent'], tracks: [1] },
      ],
      seoFields: ['shareImage'],
      fieldLabels: {
        title: { en: 'Title', de: 'Titel' },
        parent: { en: 'Parent page', de: 'Übergeordnete Seite' },
        slug: { en: 'Address', de: 'Adresse' },
        status: 'Status',
        shareImage: { en: 'Share image', de: 'Share-Bild' },
        accent: { en: 'Accent colour', de: 'Akzentfarbe' },
        body: { en: 'Content', de: 'Inhalt' },
        seo: 'SEO',
      },
      editorOwned: [BLOCKS_FIELD, SEO_FIELD],
      fieldOverrides: {
        slug: { required: false, options: { from: 'title' } },
        status: {
          options: {
            choices: [
              { value: 'draft', label: { en: 'Draft', de: 'Entwurf' } },
              { value: 'finished', label: { en: 'Finished', de: 'Fertig' } },
              { value: 'published', label: { en: 'Published', de: 'Veröffentlicht' } },
            ],
            display: 'select',
          },
        },
        shareImage: { options: { accept: 'image' } },
      },
    },
    blog: {
      label: {
        singular: { en: 'Post', de: 'Beitrag' },
        plural: { en: 'Blog', de: 'Blog' },
        new: { en: 'New post', de: 'Neuer Beitrag' },
      },
      icon: 'newspaper',
      editor: 'blocks',
      fieldLayout: [
        { kind: 'row', fields: ['title'], tracks: [1] },
        { kind: 'row', fields: ['slug', 'status'], tracks: [2, 1] },
        { kind: 'row', fields: ['starts'], tracks: [1] },
        { kind: 'row', fields: ['zone'], tracks: [1] },
        { kind: 'row', fields: ['doors'], tracks: [1] },
        { kind: 'row', fields: ['period'], tracks: [1] },
        { kind: 'row', fields: ['hours'], tracks: [1] },
        { kind: 'row', fields: ['days'], tracks: [1] },
      ],
      fieldLabels: {
        title: { en: 'Title', de: 'Titel' },
        slug: { en: 'Address', de: 'Adresse' },
        status: 'Status',
        starts: { en: 'Starts', de: 'Beginn' },
        zone: { en: 'Time zone', de: 'Zeitzone' },
        doors: { en: 'Doors open', de: 'Einlass' },
        period: { en: 'Event period', de: 'Veranstaltungszeitraum' },
        hours: { en: 'Opening hours', de: 'Öffnungszeiten' },
        days: { en: 'Market days', de: 'Markttage' },
        body: { en: 'Content', de: 'Inhalt' },
        seo: 'SEO',
      },
      editorOwned: ['body', 'seo'],
      ...(reviewWorkflow ? { workflow: { field: 'status', live: 'published', draft: 'draft' } } : {}),
      fieldOverrides: {
        title: {
          hint: {
            en: 'Shown in the browser tab and in search results.',
            de: 'Erscheint im Browser-Tab und in den Suchergebnissen.',
          },
        },
        slug: { required: false, options: { from: 'title' } },
        status: {
          options: {
            choices: [
              { value: 'draft', label: { en: 'Draft', de: 'Entwurf' } },
              reviewWorkflow
                ? { value: 'review', label: { en: 'In review', de: 'In Prüfung' } }
                : { value: 'finished', label: { en: 'Finished', de: 'Fertig' } },
              { value: 'published', label: { en: 'Published', de: 'Veröffentlicht' } },
            ],
            display: 'select',
          },
        },
        starts: { options: { zoneField: 'zone' } },
        doors: { options: { step: 15 } },
        hours: { options: { mode: 'time' } },
        days: {
          options: {
            mode: 'date',
            fromLabel: { en: 'First day', de: 'Erster Tag' },
            toLabel: { en: 'Last day', de: 'Letzter Tag' },
          },
        },
      },
    },
    team: {
      label: {
        singular: { en: 'Person', de: 'Person' },
        plural: { en: 'Team', de: 'Team' },
        new: { en: 'New person', de: 'Neue Person' },
      },
      icon: 'users',
      fieldLayout: [
        { kind: 'row', fields: ['name', 'status'], tracks: [2, 1] },
        { kind: 'row', fields: ['role', 'department'], tracks: [1, 1] },
        { kind: 'row', fields: ['photo'], tracks: [1] },
        { kind: 'row', fields: ['bio'], tracks: [1] },
        { kind: 'row', fields: ['profile', 'phone'], tracks: [1, 1] },
      ],
      fieldLabels: {
        name: 'Name',
        role: { en: 'Role', de: 'Funktion' },
        bio: { en: 'About', de: 'Über die Person' },
        photo: { en: 'Photo', de: 'Foto' },
        department: { en: 'Department', de: 'Abteilung' },
        profile: { en: 'Own page', de: 'Eigene Seite' },
        phone: { en: 'Internal phone', de: 'Interne Telefonnummer' },
        status: 'Status',
      },
      fieldOverrides: {
        status: {
          options: {
            choices: [
              { value: 'draft', label: { en: 'Draft', de: 'Entwurf' } },
              { value: 'finished', label: { en: 'Finished', de: 'Fertig' } },
              { value: 'published', label: { en: 'Published', de: 'Veröffentlicht' } },
            ],
            display: 'select',
          },
        },
        photo: { options: { accept: 'image' } },
      },
    },
    departments: {
      label: {
        singular: { en: 'Department', de: 'Abteilung' },
        plural: { en: 'Departments', de: 'Abteilungen' },
        new: { en: 'New department', de: 'Neue Abteilung' },
      },
      icon: 'folder',
      fieldLayout: [{ kind: 'row', fields: ['name', 'floor'], tracks: [2, 1] }],
      fieldLabels: { name: 'Name', floor: { en: 'Floor', de: 'Stockwerk' } },
    },
    ...(withInputs ? { inputs: inputsUi } : {}),
  },
  contentTypes,
)
