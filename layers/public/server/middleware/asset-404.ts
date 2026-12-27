import { isMissingAsset } from '../utils/asset-404'

export default defineEventHandler((event) => {
  const config = useRuntimeConfig(event)
  const path = getRequestURL(event).pathname
  if (
    !isMissingAsset(path, {
      baseURL: config.app.baseURL,
      buildAssetsDir: config.app.buildAssetsDir,
      prefixes: config.kestrel?.serverRoutePrefixes,
    })
  )
    return
  setResponseStatus(event, 404)
  return ''
})
