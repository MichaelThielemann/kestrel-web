export default defineImageSizes([
  { name: 'teaser', width: 480, height: 320, fit: 'cover', label: { en: 'Teaser card', de: 'Teaser-Karte' } },
  {
    name: 'avatar',
    width: 96,
    height: 96,
    fit: 'cover',
    quality: 90,
    label: { en: 'Author avatar', de: 'Autorenbild' },
  },
])
