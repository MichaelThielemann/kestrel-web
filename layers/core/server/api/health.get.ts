import { getKestrel, getKestrelState, probeDetailsAccess } from '../plugins/kestrel'
import { probeAnswer } from '../utils/probe-details'
import { livenessFromHealth, progressFromHealth, uptimeSeconds } from '../utils/readiness'

export default defineEventHandler(async (event) => {
  const status = getKestrelState()
  if (status.state === 'ready') {
    const kestrel = await getKestrel()
    const liveness = livenessFromHealth(kestrel)
    if (!liveness.live) {
      setResponseStatus(event, 503)
      return probeAnswer(
        event,
        { ok: false, error: liveness.error, uptimeSeconds: uptimeSeconds(), ...progressFromHealth(kestrel) },
        'ok',
        probeDetailsAccess(),
      )
    }
    return probeAnswer(
      event,
      { ok: true, uptimeSeconds: uptimeSeconds(), ...progressFromHealth(kestrel) },
      'ok',
      probeDetailsAccess(),
    )
  }

  return probeAnswer(event, { ok: true, uptimeSeconds: uptimeSeconds() }, 'ok', probeDetailsAccess())
})
