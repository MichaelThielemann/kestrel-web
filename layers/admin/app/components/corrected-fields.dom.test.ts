import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished } from 'vitest'
import { nextTick, type Component } from 'vue'
import type { MediaItem, RevisionSummary } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import MediaDetail from './MediaDetail.vue'
import MediaNewFolderDialog from './MediaNewFolderDialog.vue'
import MediaToolField from './MediaToolField.vue'
import PageHistoryDetails from './PageHistoryDetails.vue'
import Text from './field/Text.vue'

const file: MediaItem = {
  id: 'f1',
  filename: 'f1.pdf',
  folder: '',
  contentType: 'application/pdf',
  size: 1024,
  path: '/media/f1/f1.pdf',
  available: true,
  createdAt: 1,
  updatedAt: 1,
  provenance: { origin: 'human' },
  textOrigin: { alt: null, description: null, title: null },
  width: null,
  height: null,
  alt: null,
  title: null,
  description: null,
  variantCounts: { done: 0, pending: 0, error: 0, failed: 0 },
  focus: null,
  framing: { focus: null, crops: {}, width: null, height: null, ratios: [] },
  variants: [],
}
const summary: RevisionSummary = {
  id: 'r1',
  collection: 'pages',
  documentId: 'd1',
  locale: 'en',
  parentId: null,
  createdAt: 0,
  author: { id: 'u1', name: 'A' },
  kind: 'save',
  label: null,
  status: 'draft',
  live: false,
  bytes: 10,
  skipped: false,
}
const history = {
  summary,
  detail: null,
  loading: false,
  busy: false,
  isHead: false,
  branch: 1,
  canLabel: true,
  canRestore: false,
  statusChoices: [],
  dirty: false,
  values: {},
  fieldKeys: [],
  fieldLabels: {},
  blocksField: '',
  droppedFields: [],
  missingFields: [],
}
const nullCharacter = en['corrections.controlCharacters_one'].replace('{names}', en['corrections.character.null'])

const cases: {
  name: string
  component: Component
  props: Record<string, unknown>
  model?: string
  selector: string
  typed: string
  stored: string
  note: string
}[] = [
  {
    name: 'a text of content, which loses only what cannot be stored',
    component: Text,
    props: {
      id: 'title',
      name: 'Title',
      locale: 'en',
      field: { type: 'text', required: false, unique: false, options: {} },
      modelValue: '',
    },
    model: 'modelValue',
    selector: '#title',
    typed: ' a\u0007\u0000 ',
    stored: ' a\u0007 ',
    note: nullCharacter,
  },
  {
    name: 'a text of several lines of content',
    component: Text,
    props: {
      id: 'intro',
      name: 'Intro',
      locale: 'en',
      field: { type: 'text', required: false, unique: false, options: { multiline: true } },
      modelValue: '',
    },
    model: 'modelValue',
    selector: '#intro',
    typed: 'a\n\u0000b',
    stored: 'a\nb',
    note: nullCharacter,
  },
  {
    name: 'a new folder',
    component: MediaNewFolderDialog,
    props: { open: true },
    selector: '.ui-dialog__content input',
    typed: ' /Boats/ ',
    stored: 'Boats',
    note: `${en['corrections.edgeWhiteSpace']} ${en['corrections.folderForm']}`,
  },
  {
    name: 'the name of a file in its details',
    component: MediaDetail,
    props: { file, draft: { filename: 'f1.pdf', alt: '' }, dirty: true, canSave: true, canDelete: false },
    model: 'draft',
    selector: '.media-detail__form input',
    typed: 'My file.pdf',
    stored: 'My-file.pdf',
    note: en['corrections.fileNameForm'],
  },
  {
    name: 'the tool of a file, whose spaces stay',
    component: MediaToolField,
    props: { kind: 'tool', modelValue: '' },
    model: 'modelValue',
    selector: 'input',
    typed: ' Tool\u0000 ',
    stored: ' Tool ',
    note: nullCharacter,
  },
  {
    name: 'the name of a version, whose spaces stay',
    component: PageHistoryDetails,
    props: history,
    selector: '.history-details__label input',
    typed: ' Before\u0000 ',
    stored: ' Before ',
    note: nullCharacter,
  },
]

describe('a field that corrects what is typed as the server does', () => {
  it.each(cases)(
    'says for $name what it changed once it is left, and not while typing',
    async ({ component, props, model, selector, typed, stored, note }) => {
      const update =
        model === undefined ? {} : { [`onUpdate:${model}`]: (value: unknown) => wrapper.setProps({ [model]: value }) }
      const wrapper = await mountSuspended(component, { props: { ...props, ...update }, attachTo: document.body })
      onTestFinished(() => wrapper.unmount())
      await nextTick()
      const input = document.body.querySelector<HTMLInputElement>(selector)!
      const said = () => input.closest('.ui-field')?.querySelector('.ui-note-line--info')?.textContent ?? null

      input.value = typed
      input.dispatchEvent(new Event('input', { bubbles: true }))
      await nextTick()
      expect([input.value, said()]).toEqual([typed, null])

      input.dispatchEvent(new Event('change', { bubbles: true }))
      await nextTick()
      expect([input.value, said()]).toEqual([stored, note])
    },
  )
})
