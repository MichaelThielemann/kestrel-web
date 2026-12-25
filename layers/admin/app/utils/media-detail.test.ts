import { describe, expect, it } from 'vitest'
import { followStored } from './media-detail'

const base = { filename: 'a.jpg', alt: 'Hafen', updatedAt: 1 }

describe('followStored', () => {
  it('takes over what the input leaves alone, with its version', () => {
    expect(followStored(base, { filename: 'a.jpg', alt: 'Hafen' }, { filename: 'b.jpg', alt: 'Hafen im Winter', updatedAt: 2 })).toEqual({
      base: { filename: 'b.jpg', alt: 'Hafen im Winter', updatedAt: 2 }, draft: { filename: 'b.jpg', alt: 'Hafen im Winter' },
    })
  })

  it('keeps the version an edited alt text began on while another one is stored', () => {
    expect(followStored(base, { filename: 'a.jpg', alt: 'Hafen bei Nacht' }, { filename: 'b.jpg', alt: 'Hafen im Winter', updatedAt: 2 })).toEqual({
      base: { filename: 'b.jpg', alt: 'Hafen', updatedAt: 1 }, draft: { filename: 'b.jpg', alt: 'Hafen bei Nacht' },
    })
  })

  it('moves on when the stored alt text is the one the input began on, or the input itself', () => {
    const draft = { filename: 'a.jpg', alt: 'Hafen bei Nacht' }
    expect(followStored(base, draft, { filename: 'a.jpg', alt: 'Hafen', updatedAt: 2 })).toEqual({ base: { ...base, updatedAt: 2 }, draft })
    expect(followStored(base, draft, { filename: 'a.jpg', alt: 'Hafen bei Nacht', updatedAt: 2 })).toEqual({ base: { filename: 'a.jpg', alt: 'Hafen bei Nacht', updatedAt: 2 }, draft })
  })

  it('keeps an edited name whatever the file is called meanwhile', () => {
    expect(followStored(base, { filename: 'c.jpg', alt: 'Hafen' }, { filename: 'b.jpg', alt: 'Hafen', updatedAt: 2 })).toEqual({
      base: { filename: 'b.jpg', alt: 'Hafen', updatedAt: 2 }, draft: { filename: 'c.jpg', alt: 'Hafen' },
    })
  })
})
