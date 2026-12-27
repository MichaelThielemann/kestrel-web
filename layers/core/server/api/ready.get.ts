import { getKestrel, getKestrelState, probeDetailsAccess } from '../plugins/kestrel'
import { probeAnswer } from '../utils/probe-details'
import { progressFromHealth, readinessFromHealth, uptimeSeconds } from '../utils/readiness'

export default defineEventHandler(async (event) => {
  const status = getKestrelState()
  if (status.state !== 'ready') {
    setResponseStatus(event, 503)
    return probeAnswer(event, { ready: false, ...status, code: status.state }, 'ready', probeDetailsAccess())
  }

  const kestrel = await getKestrel()
  const readiness = readinessFromHealth(kestrel)
  if (!readiness.ready) {
    setResponseStatus(event, 503)
    return probeAnswer(event, { ...readiness, ...progressFromHealth(kestrel) }, 'ready', probeDetailsAccess())
  }

  return probeAnswer(
    event,
    { ready: true, uptimeSeconds: uptimeSeconds(), ...progressFromHealth(kestrel) },
    'ready',
    probeDetailsAccess(),
  )
})
