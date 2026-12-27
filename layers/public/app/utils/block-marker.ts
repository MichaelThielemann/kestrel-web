export interface BlockSelectAttrs {
  type: 'button'
  'aria-pressed': 'true' | 'false'
  'aria-label': string
  lang?: string
}

/** The attributes of the button that selects a block in the editor. */
export function blockSelectAttrs(selected: boolean, name: string, lang?: string): BlockSelectAttrs {
  return {
    type: 'button',
    'aria-pressed': selected ? 'true' : 'false',
    'aria-label': name,
    ...(lang === undefined ? {} : { lang }),
  }
}
