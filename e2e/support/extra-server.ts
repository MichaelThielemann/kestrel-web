import { spawn } from 'node:child_process'
import { closeSync, mkdirSync, openSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { REPO_ROOT } from './env.ts'

/** A built playground server of its own, started beside the shared one with a data directory of its own. */
export interface ExtraServer {
  url: string
  /** Ends the server and resolves once its process has exited. */
  stop: () => Promise<void>
}

const STOP_DEADLINE_MS = 10_000

/**
 * Starts the built playground on `port` with `dir/data` as its data directory and waits until it answers `/api/ready`; `env` adds to the server's
 * environment, `keepData` leaves the data directory of an earlier start as it is, and `KESTREL_MIGRATIONS` is `apply` unless `env` sets it. Fails when something already answers on the port or when the server exits before it is ready.
 */
export async function startExtraServer(
  port: number,
  dir: string,
  env: Record<string, string> = {},
  options: { keepData?: boolean } = {},
): Promise<ExtraServer> {
  const url = `http://127.0.0.1:${port}`
  if (
    await fetch(`${url}/api/ready`).then(
      () => true,
      () => false,
    )
  )
    throw new Error(`port ${port} is already in use`)
  if (options.keepData !== true) rmSync(dir, { recursive: true, force: true })
  mkdirSync(join(dir, 'data'), { recursive: true })
  const log = openSync(join(dir, 'server.log'), 'w')
  const child = spawn(process.execPath, [join(REPO_ROOT, 'playground', '.output', 'server', 'index.mjs')], {
    stdio: ['ignore', log, log],
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(port),
      NITRO_PORT: String(port),
      NITRO_HOST: '127.0.0.1',
      KESTREL_DATA_DIR: join(dir, 'data'),
      KESTREL_PLAYGROUND_LOGIN_LIMIT: '100',
      KESTREL_MIGRATIONS: 'apply',
      ...env,
    },
  })
  closeSync(log)
  const exited = new Promise<void>((resolve) => {
    child.once('exit', () => resolve())
  })
  const stop = async (): Promise<void> => {
    if (child.exitCode !== null || child.signalCode !== null) return
    child.kill('SIGTERM')
    const timer = setTimeout(() => child.kill('SIGKILL'), STOP_DEADLINE_MS)
    await exited
    clearTimeout(timer)
  }
  for (let attempt = 0; attempt < 240; attempt++) {
    if (child.exitCode !== null || child.signalCode !== null)
      throw new Error(`the server on port ${port} exited before it was ready, see ${join(dir, 'server.log')}`)
    const ready = await fetch(`${url}/api/ready`).then(
      (r) => r.ok,
      () => false,
    )
    if (ready && child.exitCode === null && child.signalCode === null) return { url, stop }
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  await stop()
  throw new Error(`the server on port ${port} did not become ready`)
}
