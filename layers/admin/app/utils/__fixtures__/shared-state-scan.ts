export interface Source { file: string, text: string }

const EMPTY_OR_MUTABLE = String.raw`(?:(?:ref|shallowRef|reactive|shallowReactive|create[A-Z]\w*)(?:<.*>)?\(|new (?:Weak)?(?:Map|Set)(?:<.*>)?\(\)|\[\]|\{\}|\{[^}\n]*: *(?:null|undefined)\b)`
const MODULE_STATE = new RegExp(String.raw`^(?:export )?(?:const (\w+)(?:=>|[^=\n])*= *${EMPTY_OR_MUTABLE}|let (\w+))`, 'gm')
const DEFAULT_STATE = new RegExp(String.raw`^export default ${EMPTY_OR_MUTABLE}`, 'm')
const STATE_KEY = /useState(?:<[^(\n]*>)?\(\s*(`[^`]*`|'[^']*'|[\w.]+)/g
const STORED = /\b(localStorage|sessionStorage)\.setItem\(\s*(`[^`]*`|[^,]+)/g

/** Every state of a module or of the browser that outlives a component, as `useState` key, `file:name` or `file:storage(key)`. */
export function sharedStateIn(sources: readonly Source[]): string[] {
  const constant = (name: string) => sources.map(({ text }) => new RegExp(`const ${name} = '([^']+)'`).exec(text)?.[1]).find(Boolean) ?? name
  const found = new Set<string>()
  for (const { file, text } of sources) {
    for (const [, key = ''] of text.matchAll(STATE_KEY)) found.add(key.startsWith("'") ? key.slice(1, -1) : key.startsWith('`') ? key : constant(key))
    for (const [, storage = '', key = ''] of text.matchAll(STORED)) found.add(`${file}:${storage}(${key.trim()})`)
    if (file.endsWith('.ts')) for (const [, held, variable] of text.matchAll(MODULE_STATE)) found.add(`${file}:${held ?? variable ?? ''}`)
    if (file.endsWith('.ts') && DEFAULT_STATE.test(text)) found.add(`${file}:default`)
  }
  return [...found].sort()
}
