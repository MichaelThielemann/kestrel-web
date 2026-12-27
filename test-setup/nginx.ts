import { spawn, spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { createServer, request, type IncomingHttpHeaders, type RequestListener } from 'node:http'
import { join } from 'node:path'
import { setTimeout } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { onTestFinished } from 'vitest'

export const hasNginx = spawnSync('nginx', ['-v']).status === 0

/** The nginx blocks of the section `heading` in `docs/<file>`, in their order. */
export function nginxBlocks(file: string, heading: string): string[] {
  const doc = readFileSync(fileURLToPath(new URL(`../docs/${file}`, import.meta.url)), 'utf8')
  const start = doc.indexOf(`\n### ${heading}\n`)
  if (start === -1) throw new Error(`docs/${file} has no section "${heading}"`)
  const rest = doc.slice(start + 1)
  const end = rest.slice(3).search(/\n#{2,3} /)
  const section = end === -1 ? rest : rest.slice(0, end + 3)
  return [...section.matchAll(/```nginx\n([\s\S]*?)```/g)].map((match) => match[1] ?? '')
}

export interface NginxAnswer {
  status: number | undefined
  headers: IncomingHttpHeaders
  body: string
}

function get(socketPath: string, path: string): Promise<NginxAnswer> {
  return new Promise((resolve, reject) => {
    request({ socketPath, path, agent: false }, (response) => {
      const parts: Buffer[] = []
      response.on('data', (part: Buffer) => parts.push(part))
      response.on('end', () => {
        resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(parts).toString('utf8') })
      })
    })
      .on('error', reject)
      .end()
  })
}

/** Answers requests on a free port of 127.0.0.1 until the test ends. */
export async function listen(answer: RequestListener): Promise<number> {
  const server = createServer(answer)
  onTestFinished(() => {
    server.close()
  })
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address()
  if (address === null || typeof address === 'string') throw new Error('the test server has no port')
  return address.port
}

/** Runs nginx until the test ends, with `http` in the `http` context and `server` in one server; the answer sends a path as it is written. */
export async function startNginx(
  dir: string,
  http: string,
  server: string,
): Promise<(path: string) => Promise<NginxAnswer>> {
  const socket = join(dir, 'nginx.sock')
  const conf = join(dir, 'nginx.conf')
  const temp = ['client_body', 'proxy', 'fastcgi', 'uwsgi', 'scgi']
    .map((kind) => `${kind}_temp_path ${join(dir, kind)};`)
    .join('\n')
  writeFileSync(
    conf,
    `daemon off;\npid ${join(dir, 'nginx.pid')};\nerror_log stderr;\nevents {}\nhttp {\naccess_log off;\n${temp}\n${http}\nserver {\nlisten unix:${socket};\n${server}\n}\n}\n`,
  )
  const child = spawn('nginx', ['-e', 'stderr', '-c', conf], {
    stdio: ['ignore', 'ignore', 'pipe'],
    env: { ...process.env, NGINX_TEST_DIR: dir },
  })
  onTestFinished(async () => {
    if (child.exitCode !== null) return
    await new Promise((resolve) => {
      child.once('exit', resolve)
      child.kill()
    })
  })
  let log = ''
  child.stderr.on('data', (chunk) => {
    log += String(chunk)
  })
  const refused = new Promise<never>((_resolve, reject) => {
    child.once('close', () => {
      reject(new Error(`nginx ended: ${log}`))
    })
  })
  refused.catch(() => {})
  const reached = async (): Promise<void> => {
    while (child.exitCode === null && (await get(socket, '/').catch(() => null)) === null) await setTimeout(50)
    if (child.exitCode !== null) await refused
  }
  await Promise.race([refused, reached()])
  return (path) => get(socket, path)
}
