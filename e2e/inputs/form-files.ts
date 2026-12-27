const PASSWORD = { not: 'a password is compared by the server and never shown again' } as const
const SEARCH = { not: 'a search' } as const
const CODE = { not: 'a sign-in code' } as const
const VALUE = { not: 'the control only shows a value' } as const
const COPY = { not: 'it only shows texts to copy' } as const
const PREVIEW = { not: 'the size of the preview is not sent' } as const
const UPLOAD = {
  not: 'its request is an upload, whose parts the browser does not hand out; the text goes through the same field as the one in the viewer of a file',
} as const
const MOMENT = { not: 'a point in time, not a text' } as const
const SIGN_IN = { not: 'the sign-in' } as const

/**
 * Every file of the admin with a text control that is no field component, with one entry per control: the id of the form
 * of `TEXT_FORMS` that enters it, or the reason why nothing enters it.
 */
export const FORM_FILES = {
  'components/AccountChangeDialog.vue': [COPY, COPY],
  'components/BlockAlias.vue': ['alias of a block'],
  'components/BlockFields.vue': [VALUE],
  'components/BlockPicker.vue': [SEARCH],
  'components/BlockPreviewBar.vue': [PREVIEW, PREVIEW],
  'components/ChangePasswordDialog.vue': [PASSWORD, PASSWORD, PASSWORD],
  'components/CollectionListBar.vue': [SEARCH],
  'components/CollectionPublishDialog.vue': [
    { not: 'the comment on a step for many entries is sent as it was typed, like the one on a single entry' },
  ],
  'components/InsightsGraphToolbar.vue': [SEARCH],
  'components/InsightsListBar.vue': [SEARCH],
  'components/LoginEnrollmentCode.vue': [CODE],
  'components/LoginSecondFactor.vue': [CODE],
  'components/LoginSecondFactorSetup.vue': [CODE],
  'components/MediaAltField.vue': ['alternative text of a file'],
  'components/MediaDetail.vue': ['name of a file'],
  'components/MediaMoveToDialog.vue': [{ not: 'a choice among folders' }],
  'components/MediaNewFolderDialog.vue': ['new folder'],
  'components/MediaPathBar.vue': [{ not: 'it opens a folder and sends nothing' }],
  'components/MediaRenameDialog.vue': ['new name of a folder'],
  'components/MediaToolField.vue': [{ not: 'the viewer and the upload of a file show it, and are listed with it' }],
  'components/MediaToolbar.vue': [SEARCH],
  'components/MediaUploadDialog.vue': [UPLOAD, UPLOAD],
  'components/MediaViewer.vue': ['title of a file', 'description of a file', 'tool of a file', 'model of a file'],
  'components/PageFields.vue': [VALUE],
  'components/PageHistoryDetails.vue': ['name of a version'],
  'components/ReauthDialog.vue': [PASSWORD],
  'components/SeoFields.vue': ['meta title', 'meta description', VALUE],
  'components/UserEditDialog.vue': ['new name of a user', PASSWORD, PASSWORD],
  'components/UserNewDialog.vue': ['name of a new user', PASSWORD, PASSWORD],
  'components/WorkflowDialog.vue': ['comment on a step', MOMENT],
  'components/SystemReplication.vue': [MOMENT],
  'pages/admin/login.vue': [SIGN_IN, SIGN_IN],
} as const satisfies Readonly<Record<string, ReadonlyArray<string | { not: string }>>>

/** What the report calls a form. */
export type FormId = Extract<(typeof FORM_FILES)[keyof typeof FORM_FILES][number], string>
