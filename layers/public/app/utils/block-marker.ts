export interface BlockSelectAttrs {
  type: 'button'
  'aria-pressed': 'true' | 'false'
  'aria-label': string
}

/** The attributes of the button that selects a block in the editor. */
export function blockSelectAttrs(selected: boolean, name: string): BlockSelectAttrs {
  return { type: 'button', 'aria-pressed': selected ? 'true' : 'false', 'aria-label': name }
}
