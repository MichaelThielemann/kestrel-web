import { describe, expect, it, vi } from 'vitest'
import { logSchemaOutcome, logSchemaRequest, SCHEMA_PIPELINE, schemaLogLine } from './schema-log'

describe('schemaLogLine', () => {
  it('records the request of GET /admin/schema as the http line of the API adapter does', () => {
    const line = schemaLogLine({
      runId: 'run-1',
      requestId: 'req-1',
      method: 'GET',
      path: '/api/admin/schema',
      status: 200,
      begin: performance.now() - 5,
      ip: '10.0.0.7',
    })
    expect(line).toMatchObject({
      runId: 'run-1',
      requestId: 'req-1',
      method: 'GET',
      path: '/api/admin/schema',
      pipeline: SCHEMA_PIPELINE,
      status: 200,
      ip: '10.0.0.7',
    })
    expect(line.ms).toBeGreaterThanOrEqual(5)
  })

  it('leaves out what the request did not have and cuts a long reason', () => {
    const line = schemaLogLine({
      runId: undefined,
      method: 'GET',
      path: '/api/admin/schema',
      status: 503,
      begin: performance.now(),
      reason: 'x'.repeat(300),
    })
    expect(line).not.toHaveProperty('requestId')
    expect(line).not.toHaveProperty('ip')
    expect(String(line.reason)).toHaveLength(201)
  })
})

describe('logSchemaRequest', () => {
  it('writes the line to the logger as an http entry', () => {
    const info = vi.fn()
    logSchemaRequest(
      { info },
      { runId: 'run-2', method: 'GET', path: '/api/admin/schema', status: 401, begin: performance.now() },
    )
    expect(info).toHaveBeenCalledTimes(1)
    expect(info).toHaveBeenCalledWith(
      'http',
      expect.objectContaining({ runId: 'run-2', pipeline: 'adminSchemaModel', status: 401 }),
    )
  })
})

describe('logSchemaOutcome', () => {
  const base = {
    requestId: undefined,
    method: 'GET',
    path: '/api/admin/schema',
    begin: performance.now(),
    ip: '10.0.0.7',
  }

  it('logs the status and run id the work set and returns its value', async () => {
    const info = vi.fn()
    const value = await logSchemaOutcome({ info }, base, (outcome) => {
      outcome.status = 200
      outcome.runId = 'run-3'
      return Promise.resolve('body')
    })
    expect(value).toBe('body')
    expect(info).toHaveBeenCalledTimes(1)
    expect(info).toHaveBeenCalledWith(
      'http',
      expect.objectContaining({ runId: 'run-3', status: 200, pipeline: SCHEMA_PIPELINE, ip: '10.0.0.7' }),
    )
  })

  it('logs a 500 with the message when the work throws, and rethrows the error', async () => {
    const info = vi.fn()
    const failure = new Error('the schema could not be built')
    await expect(logSchemaOutcome({ info }, base, () => Promise.reject(failure))).rejects.toBe(failure)
    expect(info).toHaveBeenCalledTimes(1)
    expect(info).toHaveBeenCalledWith(
      'http',
      expect.objectContaining({ status: 500, reason: 'the schema could not be built' }),
    )
  })

  it('logs the status of an error that carries one, keeping the run id already known', async () => {
    const info = vi.fn()
    const refusal = Object.assign(new Error('Kestrel failed to boot'), { statusCode: 503 })
    await expect(
      logSchemaOutcome({ info }, base, (outcome) => {
        outcome.runId = 'run-4'
        return Promise.reject(refusal)
      }),
    ).rejects.toBe(refusal)
    expect(info).toHaveBeenCalledWith('http', expect.objectContaining({ status: 503, runId: 'run-4' }))
  })
})
