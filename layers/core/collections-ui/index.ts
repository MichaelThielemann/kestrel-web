import type { Localized, LayoutNode, SerializedField, Workflow } from '../app/types/kestrel'
import type { CollectionModel, Feature } from '#kestrel/pipelines'
import { validateWorkflow } from './workflow'
import type { WorkflowLabels } from './workflow'
import { MOUNTS_FIELD } from '../mount-path'

const NAVIGATION_TARGET_CHOICES = {
  choices: [
    { value: '_self', label: { en: 'Same window', de: 'Gleiches Fenster' } },
    { value: '_blank', label: { en: 'New window', de: 'Neues Fenster' } },
  ],
  display: 'select' as const,
}

const NAVIGATION_LINK_OPTIONS = { types: ['internal', 'external'] as const }

const NAVIGATION_ENTRY_ROW = { kind: 'row' as const, fields: ['label', 'link', 'target'], tracks: [2, 4, 1] }

export type SerializedFieldOverride = Omit<Partial<SerializedField>, 'relation'> & {
  /** A collection field stores one id, so `many` can only be `false`. */
  relation?: Partial<Omit<NonNullable<SerializedField['relation']>, 'many'>> & { many?: false }
}

export type { Workflow }
export { resolveWorkflow } from './workflow'
export { defineSiteI18n } from '../app/utils/site-i18n'
export type { SiteI18n, SiteTextKey } from '../app/utils/site-i18n'
export { defineCollectionData } from '../collection-data/index'
export type {
  CollectionData,
  CollectionDataOptions,
  CollectionDataSearch,
  DataField,
  DataFieldPath,
  DataItemOf,
} from '../collection-data/index'

export type CollectionPlacement = 'rail' | 'system' | 'account'

const PLACEMENTS: readonly CollectionPlacement[] = ['rail', 'system', 'account']

export interface CollectionUi {
  label: { singular: Localized; plural: Localized; new?: Localized }
  icon?: string
  editor?: 'fields' | 'blocks'
  fieldLayout?: LayoutNode[]
  seoFields?: string[]
  fieldLabels?: Record<string, Localized>
  editorOwned?: string[]
  fieldOverrides?: Record<string, SerializedFieldOverride>
  placement?: CollectionPlacement
  nav?: boolean
  workflow?: Workflow
  /** The texts of the states and transitions of the `workflow` feature that have no built-in text, in both admin languages. */
  workflowLabels?: WorkflowLabels
  /** Pipelines of your own that read this collection without the workflow's live filter on purpose, which the status-filter check then leaves alone. */
  unfilteredPipelines?: string[]
  /**
   * Declares that the collection's own body schema (`schemas/<name>.body.json`) accepts `hidden: true` on its block nodes,
   * so its public reads leave hidden blocks out and its editors may hide blocks. A collection validated against the
   * generated block schema needs no declaration.
   */
  hiddenBlocks?: true
}

export type BlockTagLabels = Record<string, Localized>

export function defineBlockTags(map: BlockTagLabels): BlockTagLabels {
  for (const [tag, label] of Object.entries(map)) {
    if (typeof label !== 'string' && (typeof label !== 'object' || label === null || Array.isArray(label))) {
      throw new Error(`collections-ui: blockTags["${tag}"] must be a string or a { locale: string } map`)
    }
  }
  return map
}

export function defineCollectionsUi(
  map: Record<string, CollectionUi>,
  collections?: Record<string, CollectionModel>,
): Record<string, CollectionUi> {
  for (const [name, ui] of Object.entries(map)) {
    if (!ui.label?.singular || !ui.label?.plural) {
      throw new Error(`collections-ui: "${name}" is missing label.singular or label.plural`)
    }
    if (ui.placement !== undefined && !PLACEMENTS.includes(ui.placement)) {
      throw new Error(`collections-ui: "${name}" has invalid placement "${ui.placement}"`)
    }
    const model = collections?.[name]
    if (model?.kind === 'multi' && (ui.placement === 'system' || ui.placement === 'account')) {
      throw new Error(
        `collections-ui: "${name}" is kind "multi" and cannot use placement "${ui.placement}" (must be "rail")`,
      )
    }
    if (
      ui.unfilteredPipelines !== undefined &&
      (!Array.isArray(ui.unfilteredPipelines) ||
        ui.unfilteredPipelines.some((pipeline) => typeof pipeline !== 'string'))
    ) {
      throw new Error(`collections-ui: "${name}" unfilteredPipelines must be an array of pipeline names`)
    }
    if (ui.hiddenBlocks !== undefined && ui.hiddenBlocks !== true) {
      throw new Error(`collections-ui: "${name}" hiddenBlocks must be true or left out`)
    }
    if (ui.workflow !== undefined) {
      if (collections === undefined) {
        throw new Error(
          `collections-ui: "${name}" declares a workflow – pass the content types as the second argument: defineCollectionsUi(map, contentTypes)`,
        )
      }
      if (model === undefined) {
        throw new Error(`collections-ui: "${name}" declares a workflow but the content types have no "${name}"`)
      }
      validateWorkflow(name, ui.workflow, model)
    }
  }
  return map
}

function navigationEntryFields(withChildren: boolean): Record<string, SerializedFieldOverride> {
  const fields: Record<string, SerializedFieldOverride> = {
    label: { type: 'text', required: true, label: { en: 'Label', de: 'Label' } },
    link: { type: 'link', required: true, label: { en: 'Link', de: 'Link' }, options: NAVIGATION_LINK_OPTIONS },
    target: {
      type: 'choice',
      default: '_self',
      label: { en: 'Target', de: 'Ziel' },
      options: NAVIGATION_TARGET_CHOICES,
    },
  }
  if (withChildren) {
    fields.children = {
      type: 'repeater',
      default: [],
      label: { en: 'Sub items', de: 'Untereinträge' },
      options: {
        fields: navigationEntryFields(false),
        fieldLayout: [NAVIGATION_ENTRY_ROW],
      },
    }
  }
  return fields
}

const TITLE_ROW_FIELDS = ['titlePosition', 'titleSeparator', 'title']

export function presetCollectionsUi({
  features,
  collections,
}: {
  features: readonly Feature[]
  collections?: Record<string, { kind?: 'single' | 'multi'; fields: Record<string, unknown>; mount?: boolean }>
}): Record<string, CollectionUi> {
  const mounted = Object.entries(collections ?? {})
    .filter(([name, model]) => name !== 'pages' && model.mount === true)
    .map(([name]) => name)
  const settingsFields = {
    ...(collections?.settings?.fields ?? {}),
    ...(mounted.length > 0 ? { [MOUNTS_FIELD]: { type: 'json', required: true } } : {}),
  }
  const titleRow = TITLE_ROW_FIELDS.filter((name) => name in settingsFields)
  const settingsLayout: LayoutNode[] | undefined = collections
    ? [
        ...(titleRow.length
          ? [{ kind: 'row' as const, fields: titleRow, tracks: titleRow.map((name) => (name === 'title' ? 2 : 1)) }]
          : []),
        ...Object.keys(settingsFields)
          .filter((name) => !titleRow.includes(name))
          .map((name) => ({ kind: 'row' as const, fields: [name], tracks: [1] })),
      ]
    : undefined
  const ui: Record<string, CollectionUi> = {
    settings: {
      label: { singular: { en: 'Settings', de: 'Einstellungen' }, plural: { en: 'Settings', de: 'Einstellungen' } },
      icon: 'settings',
      placement: 'system',
      ...(settingsLayout ? { fieldLayout: settingsLayout } : {}),
      fieldLabels: {
        title: { en: 'Site title', de: 'Website-Titel' },
        ...('description' in settingsFields
          ? { description: { en: 'Site description', de: 'Website-Beschreibung' } }
          : {}),
        navigation: { en: 'Navigation', de: 'Navigation' },
        ...('titleSeparator' in settingsFields ? { titleSeparator: { en: 'Separator', de: 'Trenner' } } : {}),
        ...('titlePosition' in settingsFields
          ? { titlePosition: { en: 'Site title position', de: 'Position des Website-Titels' } }
          : {}),
        ...(mounted.length > 0 ? { [MOUNTS_FIELD]: { en: 'Mounted collections', de: 'Eingebundene Sammlungen' } } : {}),
      },
      fieldOverrides: {
        ...('titlePosition' in settingsFields
          ? {
              titlePosition: {
                options: {
                  display: 'select',
                  choices: [
                    { value: 'suffix', label: { en: 'After the page title', de: 'Nach dem Seitentitel' } },
                    { value: 'prefix', label: { en: 'Before the page title', de: 'Vor dem Seitentitel' } },
                  ],
                },
              },
            }
          : {}),
        ...(mounted.length > 0
          ? { [MOUNTS_FIELD]: { type: 'mounts', default: {}, options: { collections: mounted } } }
          : {}),
        navigation: {
          type: 'repeater',
          options: {
            fields: navigationEntryFields(true),
            fieldLayout: [NAVIGATION_ENTRY_ROW, { kind: 'row', fields: ['children'], tracks: [1] }],
          },
        },
      },
    },
  }

  if (features.includes('redirects')) {
    ui.redirects = {
      label: {
        singular: { en: 'Redirects', de: 'Weiterleitungen' },
        plural: { en: 'Redirects', de: 'Weiterleitungen' },
      },
      icon: 'link-2',
      placement: 'system',
      fieldLabels: {
        rules: { en: 'Rules', de: 'Regeln' },
      },
      fieldOverrides: {
        rules: {
          type: 'repeater',
          hint: {
            en: 'Browsers remember permanent redirects. For time-limited campaigns, choose temporary.',
            de: 'Browser merken sich dauerhafte Weiterleitungen. Für befristete Aktionen wählen Sie „vorübergehend“.',
          },
          options: {
            fields: {
              from: { type: 'text', required: true, label: { en: 'From', de: 'Von' } },
              to: { type: 'text', required: true, label: { en: 'To', de: 'Nach' } },
              status: {
                type: 'choice',
                required: true,
                default: '301',
                label: { en: 'Status', de: 'Status' },
                options: {
                  choices: [
                    { value: '301', label: { en: '301 – permanent', de: '301 – dauerhaft' } },
                    { value: '302', label: { en: '302 – temporary', de: '302 – vorübergehend' } },
                    {
                      value: '307',
                      label: { en: '307 – temporary, with form data', de: '307 – vorübergehend, mit Formulardaten' },
                    },
                    {
                      value: '308',
                      label: { en: '308 – permanent, with form data', de: '308 – dauerhaft, mit Formulardaten' },
                    },
                  ],
                  display: 'select',
                },
              },
            },
            fieldLayout: [{ kind: 'row', fields: ['from', 'to', 'status'], tracks: [3, 3, 3] }],
          },
        },
      },
    }
  }

  return ui
}

export {
  SEO_FIELD,
  LAYOUT_FIELD,
  TITLE_FIELD,
  STATUS_FIELD,
  BODY_FIELD,
  SLUG_FIELD,
  STATUS_VALUES,
  collectionLayoutProblems,
  serializeCollection,
  serializeCollections,
} from './serialize'
export type { CollectionRouting, ContentField, ContentType } from './serialize'
export { adminTypeForStorage, customFieldTypes, defineFieldTypes, STORAGE_FIELD_TYPES } from '../field-types'
export type { CustomFieldTypes, FieldTypeDefinition, FieldTypes, StorageFieldType } from '../field-types'
