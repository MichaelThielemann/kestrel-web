import { computed, nextTick, onUnmounted, ref, useId, watch, type Ref } from 'vue'
import type { Editor } from '@tiptap/vue-3'
import { richtextLinkHref, parseRichtextLinkHref } from '#kestrel-core/app/utils/richtext-links'
import { boundaryCast } from '#kestrel/cast'
import { isAllowedLinkHref } from '../utils/richtext/link-url'
import { useT } from '#kestrel-admin/composables/useT'
import { useCorrectedInput } from './useCorrectedInput'
import { linkCorrection } from '../utils/link-correction'

/** State and actions of the rich text toolbar's two link panels; `tick` changes with every editor transaction. */
export function useRichtextLink(getEditor: () => Editor | undefined, tick: Ref<number>) {
  const { t } = useT()
  const linkOpen = ref(false)
  const linkUrl = ref('')
  const linkRefused = ref(false)
  const linkErrorId = useId()
  const linkInternalOpen = ref(false)
  const pickCollection = ref<string | null>(null)
  const pickRecordId = ref<string | null>(null)
  const linkPanelId = useId()
  const internalPanelId = useId()
  const internalTitleId = useId()
  const announcement = ref('')
  const linkPanel = ref<HTMLElement | null>(null)
  const internalPanel = ref<HTMLElement | null>(null)

  function activeHref(): string | undefined {
    return boundaryCast<string | undefined>(getEditor()!.getAttributes('link').href, 'host')
  }

  const typed = useCorrectedInput(linkUrl, {
    ...linkCorrection('url'),
    stored: () => (linkOpen.value ? (activeHref() ?? '') : ''),
  })
  const askedWithoutText = ref(false)
  const unapplied = ref(false)
  const note = computed(() =>
    unapplied.value && typed.note.value !== null
      ? `${typed.note.value} ${t('richtext.linkCorrectedApply')}`
      : typed.note.value,
  )
  const lacksText = () => {
    const editor = getEditor()!
    return editor.state.selection.empty && !editor.isActive('link')
  }
  const noText = computed(() => {
    void tick.value
    return askedWithoutText.value && lacksText()
      ? { message: t('richtext.linkNoSelection'), fix: t('richtext.linkNoSelectionFix') }
      : null
  })

  const inLink = computed(() => {
    void tick.value
    return getEditor()?.isActive('link') === true
  })
  const inInternalLink = computed(() => {
    void tick.value
    return inLink.value && parseRichtextLinkHref(activeHref()) !== null
  })

  function focusPanel(panel: () => HTMLElement | null, selector: string) {
    void nextTick(() => panel()?.querySelector<HTMLElement>(selector)?.focus())
  }

  function openInternalPanel() {
    linkOpen.value = false
    const parsed = parseRichtextLinkHref(activeHref())
    pickCollection.value = parsed?.collection ?? null
    pickRecordId.value = parsed?.id ?? null
    askedWithoutText.value = false
    linkInternalOpen.value = true
    focusPanel(() => internalPanel.value, '[role="combobox"], input')
  }

  function toggleLink() {
    if (linkOpen.value) {
      linkOpen.value = false
      return
    }
    const href = activeHref()
    if (getEditor()!.isActive('link') && parseRichtextLinkHref(href)) {
      openInternalPanel()
      return
    }
    linkInternalOpen.value = false
    linkUrl.value = href ?? ''
    linkRefused.value = false
    askedWithoutText.value = false
    typed.clear()
    unapplied.value = false
    linkOpen.value = true
    focusPanel(() => linkPanel.value, 'input')
  }
  function applyLink() {
    const e = getEditor()!
    unapplied.value = typed.settle() !== undefined
    if (unapplied.value) return
    const href = linkUrl.value
    if (href && lacksText()) {
      askedWithoutText.value = true
      return
    }
    if (href && !isAllowedLinkHref(href)) {
      linkRefused.value = true
      return
    }
    if (href) e.chain().focus().extendMarkRange('link').setLink({ href }).run()
    linkOpen.value = false
    linkUrl.value = ''
    linkRefused.value = false
  }

  function toggleInternalLink() {
    if (linkInternalOpen.value) {
      linkInternalOpen.value = false
      return
    }
    openInternalPanel()
  }
  function applyInternalLink() {
    const e = getEditor()!
    if (pickCollection.value && pickRecordId.value && lacksText()) {
      askedWithoutText.value = true
      return
    }
    if (pickCollection.value && pickRecordId.value) {
      e.chain()
        .focus()
        .extendMarkRange('link')
        .setLink({ href: richtextLinkHref(pickCollection.value, pickRecordId.value) })
        .run()
    }
    linkInternalOpen.value = false
    pickCollection.value = null
    pickRecordId.value = null
  }

  function removeLink() {
    getEditor()!.chain().focus().extendMarkRange('link').unsetLink().run()
    linkOpen.value = false
    linkInternalOpen.value = false
    linkUrl.value = ''
    linkRefused.value = false
    pickCollection.value = null
    pickRecordId.value = null
  }

  function closePanelOnEscape(event: KeyboardEvent) {
    const target = event.target
    if (event.defaultPrevented || (target instanceof HTMLElement && target.getAttribute('aria-expanded') === 'true'))
      return
    linkOpen.value = false
    linkInternalOpen.value = false
    event.stopPropagation()
    getEditor()?.commands.focus()
  }

  const panelOpen = computed(() => linkOpen.value || linkInternalOpen.value)
  function closePanels() {
    linkOpen.value = false
    linkInternalOpen.value = false
  }

  const stopAnnounce = watch(linkInternalOpen, (open) => {
    announcement.value = open ? t('richtext.linkInternalOpened') : ''
  })
  onUnmounted(stopAnnounce)

  return {
    linkOpen,
    linkUrl,
    linkRefused,
    linkErrorId,
    linkInternalOpen,
    pickCollection,
    pickRecordId,
    linkPanelId,
    internalPanelId,
    internalTitleId,
    announcement,
    linkPanel,
    internalPanel,
    inLink,
    inInternalLink,
    noText,
    note,
    leaveUrl: typed.leave,
    toggleLink,
    applyLink,
    toggleInternalLink,
    applyInternalLink,
    removeLink,
    closePanelOnEscape,
    panelOpen,
    closePanels,
  }
}
