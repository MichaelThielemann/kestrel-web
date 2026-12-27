export const IMAGE_SIZES_FILE = 'app/image-sizes.ts'

/** What is wrong with a size name nothing declares, at `place`. */
export const unknownImageSize = (place: string, name: string): string =>
  `${place} names the image size "${name}", which no defineBlock, media field or ${IMAGE_SIZES_FILE} declares. Declare it in ${IMAGE_SIZES_FILE} or correct the name`

function recordOf(value: unknown): object | undefined {
  return typeof value === 'object' && value !== null ? value : undefined
}

function overrideProblems(override: object, where: string, path: string, known: ReadonlySet<string>): string[] {
  const options = recordOf(Reflect.get(override, 'options')) ?? {}
  const rows = recordOf(Reflect.get(options, 'fields'))
  const nested = Object.entries(rows ?? {}).flatMap(([name, row]) => {
    const inner = recordOf(row)
    return inner === undefined ? [] : overrideProblems(inner, where, `${path}.${name}`, known)
  })
  const declared: unknown = Reflect.get(options, 'imageSizes')
  if (declared === undefined) return nested
  const at = `${where} field "${path}"`
  if (!Array.isArray(declared) || declared.some((entry) => typeof entry !== 'string')) {
    return [
      ...nested,
      `${at}: imageSizes takes size names only. Declare the size in ${IMAGE_SIZES_FILE} and name it here`,
    ]
  }
  return [
    ...nested,
    ...declared.filter((name: string) => !known.has(name)).map((name: string) => unknownImageSize(at, name)),
  ]
}

/** What is wrong with the `imageSizes` the `fieldOverrides` of `collectionsUi` name. */
export function collectionImageSizeProblems(
  collectionsUi: Record<string, unknown>,
  known: ReadonlySet<string>,
): string[] {
  return Object.entries(collectionsUi).flatMap(([collection, ui]) => {
    const overrides = recordOf(Reflect.get(recordOf(ui) ?? {}, 'fieldOverrides'))
    return Object.entries(overrides ?? {}).flatMap(([field, override]) => {
      const entry = recordOf(override)
      return entry === undefined ? [] : overrideProblems(entry, `collectionsUi "${collection}"`, field, known)
    })
  })
}
