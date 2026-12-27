import type { DisplayText } from '../utils/display-text'
import { computed, ref, shallowRef } from 'vue'
import type { PageTreeNode } from '#kestrel-admin/types/api'
import type { ActionDeps } from '../actions/types'
import { apiErrorDisplay } from '../utils/api-failure'

/** One row of the page tree as it renders: the node, its depth, its place among its siblings and its sorted children's ids. */
export interface PageTreeRow {
  node: PageTreeNode
  depth: number
  position: number
  siblings: number
  children: string[]
}

const STORAGE_PREFIX = 'kestrel.admin.tree.'

function readExpanded(collection: string): Set<string> {
  if (!import.meta.client) return new Set()
  try {
    const raw = sessionStorage.getItem(STORAGE_PREFIX + collection)
    const parsed: unknown = raw === null ? [] : JSON.parse(raw)
    return new Set(Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [])
  } catch {
    return new Set()
  }
}

function writeExpanded(collection: string, ids: ReadonlySet<string>): void {
  if (!import.meta.client) return
  try {
    sessionStorage.setItem(STORAGE_PREFIX + collection, JSON.stringify([...ids]))
  } catch {
    return
  }
}

/** Every id below `id` in `nodes`, following parent links; a cycle stops where it closes. */
export function descendantsOf(nodes: readonly PageTreeNode[], id: string): Set<string> {
  const children = new Map<string, string[]>()
  for (const node of nodes) {
    if (node.parent === null) continue
    children.set(node.parent, [...(children.get(node.parent) ?? []), node.id])
  }
  const out = new Set<string>()
  const queue = [...(children.get(id) ?? [])]
  while (queue.length > 0) {
    const next = queue.pop()!
    if (out.has(next) || next === id) continue
    out.add(next)
    queue.push(...(children.get(next) ?? []))
  }
  return out
}

/** Siblings sorted by `label` (the node's own by default); a node whose parent is unknown counts as a root. */
export function childrenByParent(
  nodes: readonly PageTreeNode[],
  label: (node: PageTreeNode) => string = (node) => node.label,
): Map<string | null, PageTreeNode[]> {
  const known = new Set(nodes.map((node) => node.id))
  const out = new Map<string | null, PageTreeNode[]>()
  for (const node of nodes) {
    const parent = node.parent !== null && known.has(node.parent) ? node.parent : null
    out.set(parent, [...(out.get(parent) ?? []), node])
  }
  for (const list of out.values()) list.sort((a, b) => label(a).localeCompare(label(b)) || a.id.localeCompare(b.id))
  return out
}

function visibleChildren(
  children: Map<string | null, PageTreeNode[]>,
  visible: ReadonlySet<string> | null,
): Map<string | null, PageTreeNode[]> {
  if (visible === null) return children
  const out = new Map<string | null, PageTreeNode[]>()
  for (const [parent, list] of children) {
    const kept = list.filter((node) => visible.has(node.id))
    if (kept.length > 0) out.set(parent, kept)
  }
  return out
}

/** The ids of the nodes that match `filter` and of all their ancestors; a cycle stops where it closes. */
export function matchesWithAncestors(
  nodes: readonly PageTreeNode[],
  filter: (node: PageTreeNode) => boolean,
): { matches: Set<string>; visible: Set<string> } {
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const matches = new Set<string>()
  const visible = new Set<string>()
  for (const node of nodes) {
    if (!filter(node)) continue
    matches.add(node.id)
    let current: PageTreeNode | undefined = node
    while (current && !visible.has(current.id)) {
      visible.add(current.id)
      current = current.parent === null ? undefined : byId.get(current.parent)
    }
  }
  return { matches, visible }
}

/**
 * The pages of a collection with a parent field as a tree, siblings sorted by `label`, and which of its branches stay open while the browser tab lives.
 * While `filter` returns a function, the rows hold only the pages it accepts and their ancestors, with every branch open; opening and closing a branch
 * then lasts until the filter changes and leaves the remembered branches untouched. A `load` in the background keeps the
 * rows after a failure; `quiet` says whether the rows shown came from one.
 */
export function usePageTree(
  deps: Pick<ActionDeps, 'api' | 'capabilities' | 't'>,
  collection: string,
  label?: (node: PageTreeNode) => string,
  filter?: () => ((node: PageTreeNode) => boolean) | null,
) {
  const nodes = ref<PageTreeNode[]>([])
  const loading = ref(false)
  const quiet = ref(false)
  const error = ref<DisplayText>('')
  const expanded = ref<Set<string>>(readExpanded(collection))
  const available = computed(() => deps.capabilities.hasVerb(collection, 'tree'))

  async function load(background = false): Promise<void> {
    if (!available.value) return
    if (!background) loading.value = true
    try {
      const answer = await deps.api<PageTreeNode[]>(deps.capabilities.verbRoute(collection, 'tree'), { background })
      quiet.value = background
      nodes.value = answer
      error.value = ''
    } catch (e) {
      if (!background) error.value = apiErrorDisplay(deps.t, e, deps.t('tree.loadError'))
    } finally {
      if (!background) loading.value = false
    }
  }

  const activeFilter = computed(() => filter?.() ?? null)
  const filtered = computed(() =>
    activeFilter.value === null ? null : matchesWithAncestors(nodes.value, activeFilter.value),
  )
  const filtering = computed(() => activeFilter.value !== null)
  const matchCount = computed(() => filtered.value?.matches.size ?? 0)
  const matchIds = computed<ReadonlySet<string>>(() => filtered.value?.matches ?? new Set())

  const children = computed(() =>
    visibleChildren(childrenByParent(nodes.value, label), filtered.value?.visible ?? null),
  )

  const collapsedWhileFiltering = shallowRef<{ filter: unknown; ids: Set<string> }>({ filter: null, ids: new Set() })

  const openIds = computed<ReadonlySet<string>>(() => {
    if (activeFilter.value === null) return expanded.value
    const collapsed =
      collapsedWhileFiltering.value.filter === activeFilter.value
        ? collapsedWhileFiltering.value.ids
        : new Set<string>()
    const ids = new Set<string>()
    for (const parent of children.value.keys()) if (parent !== null && !collapsed.has(parent)) ids.add(parent)
    return ids
  })

  const rows = computed<PageTreeRow[]>(() => {
    const out: PageTreeRow[] = []
    const seen = new Set<string>()
    const visit = (parent: string | null, depth: number) => {
      const siblings = children.value.get(parent) ?? []
      siblings.forEach((node, index) => {
        if (seen.has(node.id)) return
        seen.add(node.id)
        const kids = (children.value.get(node.id) ?? []).map((child) => child.id)
        out.push({ node, depth, position: index + 1, siblings: siblings.length, children: kids })
        if (kids.length > 0 && openIds.value.has(node.id)) visit(node.id, depth + 1)
      })
    }
    visit(null, 0)
    return out
  })

  function setExpanded(id: string, open: boolean): void {
    const current = activeFilter.value
    if (current !== null) {
      const ids = new Set(collapsedWhileFiltering.value.filter === current ? collapsedWhileFiltering.value.ids : [])
      if (open) ids.delete(id)
      else ids.add(id)
      collapsedWhileFiltering.value = { filter: current, ids }
      return
    }
    const next = new Set(expanded.value)
    if (open) next.add(id)
    else next.delete(id)
    expanded.value = next
    writeExpanded(collection, next)
  }

  function parentOf(id: string): string | null {
    const node = nodes.value.find((entry) => entry.id === id)
    return node?.parent ?? null
  }

  return {
    nodes,
    rows,
    loading,
    quiet,
    error,
    available,
    expanded,
    openIds,
    filtering,
    matchCount,
    matchIds,
    load,
    setExpanded,
    parentOf,
  }
}
