import type { Kestrel, Logger } from '@michaelthielemann/kestrel'
import { createKestrelHandler } from '@michaelthielemann/kestrel-h3'
import { createError, defineEventHandler, type EventHandler } from 'h3'
import { redactingConflictLabels } from './conflict-labels'
import { MOUNT_PATH } from '../../mount-path'
import { bootFailure, type KestrelStatus } from './boot-failure'
import type { ProbeDetails } from './probe-details'
import { clientIpOptions, truncateAddress, type ClientAddressPolicy } from './ip-allowlist'
import { createIndexFileHandler } from './index-files'
import type { BodyLimits } from './body-limits'
import { createPublicMediaHandler, withHeadRoutes } from './public-media'

export interface KestrelHandlerWiring {
  /** Receives one `http` line per request on every handler, refusals before the pipeline included; the lines of `/media/**` and the index files carry the client address cut to its network. */
  logger: Logger
  /** The client-address policy, read once the instance has booted. */
  policy: () => ClientAddressPolicy
  /** The app's base URL, below which the search index files are asked for; `/` by default. */
  baseURL?: () => string
  /** Content types the API serves inline rather than as attachments. */
  inlineTypes: (kestrel: Kestrel) => readonly string[]
  /** The largest request body the API accepts, `undefined` for no limit. */
  maxBodyBytes: (kestrel: Kestrel) => number | undefined
  /** The JSON body limit, its read deadline and the limit of all bodies held at the same time; a member that is absent keeps Kestrel's default. */
  bodyLimits?: () => BodyLimits
  /** Called with the error when the boot promise rejects, before the 503 handlers are installed. */
  onBootFailure: (err: unknown) => void
  /** The boot status the 503 answer carries. */
  status: () => KestrelStatus
  /** Who reads the error of the 503 answer; default `all`. */
  details?: () => ProbeDetails
}

export interface KestrelHandlers {
  /** Answers the API under `MOUNT_PATH`. */
  kestrelHandler: Promise<EventHandler>
  /** Answers `/media/**` on the site root with the public file and variant routes only. */
  publicMediaHandler: Promise<EventHandler>
  /** Answers `/sitemap.xml`, `/robots.txt`, `/llms.txt` and `/llms-full.txt` on the site root from the last export. */
  indexFileHandler: Promise<EventHandler>
}

function withTruncatedAddress(logger: Logger): Logger {
  return {
    step: (entry) => logger.step(entry),
    info: (message, data) => {
      if (data === undefined || !('ip' in data)) {
        logger.info(message, data)
        return
      }
      const { ip, ...rest } = data
      const network = typeof ip === 'string' ? truncateAddress(ip) : undefined
      logger.info(message, network === undefined ? rest : { ...rest, ip: network })
    },
    ...(logger.warn === undefined ? {} : { warn: (message, data) => logger.warn?.(message, data) }),
    error: (message, data) => logger.error(message, data),
  }
}

/** The HTTP handlers of the Nitro plugin, built from the booting instance; when boot fails, each answers 503 with the boot status. */
export function kestrelHandlers(booting: Promise<Kestrel>, wiring: KestrelHandlerWiring): KestrelHandlers {
  const failed = (err: unknown): EventHandler => {
    wiring.onBootFailure(err)
    return defineEventHandler(() => {
      throw createError(bootFailure(wiring.status(), wiring.details?.()))
    })
  }
  const siteLogger = withTruncatedAddress(wiring.logger)
  return {
    kestrelHandler: booting
      .then((kestrel) =>
        defineEventHandler(
          redactingConflictLabels(
            kestrel,
            createKestrelHandler(
              {
                run: kestrel.run.bind(kestrel),
                triggers: { ...kestrel.triggers, http: withHeadRoutes(kestrel.triggers.http) },
              },
              {
                mountPath: MOUNT_PATH,
                logger: wiring.logger,
                ...clientIpOptions(wiring.policy()),
                inlineTypes: wiring.inlineTypes(kestrel),
                maxBodyBytes: wiring.maxBodyBytes(kestrel),
                ...wiring.bodyLimits?.(),
              },
            ),
          ),
        ),
      )
      .catch(failed),
    publicMediaHandler: booting
      .then((kestrel) => createPublicMediaHandler(kestrel, wiring.policy(), siteLogger))
      .catch(failed),
    indexFileHandler: booting
      .then((kestrel) => createIndexFileHandler(kestrel, wiring.policy(), siteLogger, wiring.baseURL?.()))
      .catch(failed),
  }
}
