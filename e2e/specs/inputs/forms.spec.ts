import { join } from 'node:path'
import type { InputObservation } from '@michaelthielemann/kestrel-contracts/testing/inputFields'
import { runInForm } from '../../inputs/batch.ts'
import { allowPaste } from '../../inputs/enter.ts'
import { FORM_FILES } from '../../inputs/form-files.ts'
import { STEP_COMMENT, TEXT_FORMS } from '../../inputs/forms.ts'
import { keysOf } from '../../inputs/kinds.ts'
import { FORM_DIFFERENCES } from '../../inputs/known-differences.ts'
import { gapsOf, reportInputs } from '../../inputs/report.ts'
import { WriteTap } from '../../inputs/tap.ts'
import { Api } from '../../support/api.ts'
import { ADMIN, ADMIN_STATE, EXTRA_PORTS, WORK_DIR } from '../../support/env.ts'
import { startExtraServer } from '../../support/extra-server.ts'
import { test } from '../../support/fixtures.ts'

test.use({ storageState: ADMIN_STATE })
test.describe.configure({ mode: 'serial', timeout: 300_000 })

const observations: InputObservation[] = []

test.beforeEach(({ page }) => allowPaste(page))

for (const id of keysOf(TEXT_FORMS)) {
  test(`inputs reach the request: ${id}`, async ({ page, adminApi }) => {
    observations.push(...(await runInForm(page, adminApi, new WriteTap(page), id, TEXT_FORMS[id])))
  })
}

test.describe('with a workflow', () => {
  const url = `http://127.0.0.1:${EXTRA_PORTS.inputsWorkflow}`
  test.use({ baseURL: url, storageState: { cookies: [], origins: [] } })

  test('inputs reach the request: comment on a step', async ({ page }) => {
    const server = await startExtraServer(EXTRA_PORTS.inputsWorkflow, join(WORK_DIR, 'inputs-workflow'), {
      KESTREL_PLAYGROUND_WORKFLOW: '1',
    })
    try {
      await page.goto('/admin')
      await page.locator('input[autocomplete=username]').fill(ADMIN.username)
      await page.locator('input[type=password]').fill(ADMIN.password)
      await page.keyboard.press('Enter')
      await page.locator('#admin-main').waitFor()
      observations.push(
        ...(await runInForm(
          page,
          await new Api(url).login(ADMIN.username, ADMIN.password),
          new WriteTap(page),
          'comment on a step',
          STEP_COMMENT,
        )),
      )
    } finally {
      await server.stop()
    }
  })
})

test('every other outcome is a known difference', () => {
  reportInputs('forms', observations, FORM_DIFFERENCES, [
    { reason: 'what keys can enter is only typed in these forms', items: ['pasting such a text'] },
    ...gapsOf(
      Object.entries(FORM_FILES).flatMap(([file, controls]) =>
        controls.flatMap((control) => (typeof control === 'string' ? [] : [[file, control.not] as const])),
      ),
    ),
  ])
})
