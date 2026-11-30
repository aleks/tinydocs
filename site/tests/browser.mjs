import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { once } from 'node:events'
import { chromium } from '../../web/node_modules/playwright/index.mjs'
import { siteServer } from '../lib/server.mjs'
import { output } from '../build.mjs'

const manifest = JSON.parse(await readFile(new URL('../dist/build.json', import.meta.url), 'utf8'))
const browser = await chromium.launch({ channel: 'chromium' })
let count = 0
try {
  for (const prefix of ['/', '/tinydocs/']) {
    const server = siteServer(output, prefix)
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    try {
      const base = `http://127.0.0.1:${server.address().port}${prefix}`
      for (const mode of ['light', 'dark'])
        for (const width of [1440, 390, 320]) {
          const context = await browser.newContext({
              viewport: { width, height: 900 },
              colorScheme: mode,
            }),
            page = await context.newPage(),
            errors = []
          page.on('pageerror', (e) => errors.push(e.message))
          await page.route('**/*', (route) => {
            if (route.request().url().startsWith(base)) return route.continue()
            errors.push(`Unexpected external request ${route.request().url()}`)
            return route.abort()
          })
          for (const entry of manifest.pages) {
            const response = await page.goto(base + entry.file)
            assert.equal(response.status(), 200)
            assert.equal(await page.locator('h1').count(), 1)
            assert.ok(
              await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
              `${prefix}${entry.file}: horizontal overflow at ${width} ${mode}`,
            )
            const images = await page
              .locator('img')
              .evaluateAll((images) =>
                images.every((image) => image.complete && image.naturalWidth > 0 && image.alt),
              )
            assert.ok(images, `${entry.file}: image load/alt`)
            if (entry.file === 'index.html') {
              await page.keyboard.press('Tab')
              assert.equal(
                await page.evaluate(() => document.activeElement.textContent),
                'Skip to content',
              )
              await page.keyboard.press('Enter')
              assert.equal(await page.evaluate(() => document.activeElement.id), 'main')
              if (width < 760) {
                await page.getByText('Browse documentation', { exact: true }).click()
                assert.ok(
                  await page
                    .getByRole('navigation', {
                      name: 'Mobile documentation',
                      exact: true,
                    })
                    .isVisible(),
                )
                await page.getByText('Browse documentation', { exact: true }).click()
              }
            }
            count++
          }
          assert.deepEqual(errors, [])
          await context.close()
        }
    } finally {
      server.closeAllConnections()
      await new Promise((resolve) => server.close(resolve))
    }
  }
  console.log(`Passed ${count} static documentation browser scenarios`)
} finally {
  await browser.close()
}
