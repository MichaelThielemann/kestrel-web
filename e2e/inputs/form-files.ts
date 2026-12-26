/**
 * Every file of the admin with a text control that is no field component, and what becomes of its text: the ids of the
 * forms of `TEXT_FORMS` that enter it, or the reason why it is not entered.
 */
export const FORM_FILES = {
  "components/AccountChangeDialog.vue": "it only shows texts to copy",
  "components/BlockAlias.vue": ["alias of a block"],
  "components/BlockFields.vue": "the control only shows a value",
  "components/BlockPicker.vue": "a search",
  "components/BlockPreviewBar.vue": "the size of the preview is not sent",
  "components/ChangePasswordDialog.vue": "a password is compared by the server and never shown again",
  "components/CollectionListBar.vue": "a search",
  "components/CollectionPublishDialog.vue": "the comment on a step for many entries goes through the same trim as the one on a single entry",
  "components/InsightsGraphToolbar.vue": "a search",
  "components/InsightsListBar.vue": "a search",
  "components/LoginEnrollmentCode.vue": "a sign-in code",
  "components/LoginSecondFactor.vue": "a sign-in code",
  "components/LoginSecondFactorSetup.vue": "a sign-in code",
  "components/MediaAltField.vue": ["alternative text of a file"],
  "components/MediaDetail.vue": ["name of a file"],
  "components/MediaMoveToDialog.vue": "a choice among folders",
  "components/MediaNewFolderDialog.vue": ["new folder"],
  "components/MediaPathBar.vue": "it opens a folder and sends nothing",
  "components/MediaRenameDialog.vue": ["new name of a folder"],
  "components/MediaToolbar.vue": "a search",
  "components/MediaUploadDialog.vue": "its request is an upload, whose parts the browser does not hand out; tool and model lose their outer spaces like the tool of a file",
  "components/MediaViewer.vue": ["title of a file", "description of a file", "tool of a file"],
  "components/PageFields.vue": "the control only shows a value",
  "components/PageHistoryDetails.vue": ["name of a version"],
  "components/ReauthDialog.vue": "a password is compared by the server and never shown again",
  "components/SeoFields.vue": ["meta title", "meta description"],
  "components/UserEditDialog.vue": ["new name of a user"],
  "components/UserNewDialog.vue": ["name of a new user"],
  "components/WorkflowDialog.vue": ["comment on a step"],
  "components/SystemReplication.vue": "a point in time to restore, not a text",
  "pages/admin/login.vue": "the sign-in",
} as const satisfies Readonly<Record<string, readonly string[] | string>>;

type FormFile = (typeof FORM_FILES)[keyof typeof FORM_FILES];
/** What the report calls a form. */
export type FormId = Extract<FormFile, readonly string[]>[number];
