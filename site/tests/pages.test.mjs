import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { app } from '../app.mjs'

test('Pages checks documentation and deploys only static output from main', async () => {
  const workflow = await readFile(
    new URL('../../.github/workflows/documentation.yml', import.meta.url),
    'utf8',
  )
  const [build, deploy] = workflow.split('\n  deploy:')
  assert.match(build, /branches: \[main\]/)
  assert.match(build, /workflow_dispatch:/)
  assert.ok(build.includes(`'web/public/${app.icon}'`))
  assert.match(build, /run: npm --prefix site run check/)
  assert.match(build, /path: site\/dist\s/)
  assert.doesNotMatch(build, /: write/)
  assert.match(deploy, /if: github.ref == 'refs\/heads\/main'/)
  assert.match(deploy, /needs: build/)
  assert.match(deploy, /name: github-pages/)
  assert.match(deploy, /pages: write/)
  assert.match(deploy, /id-token: write/)
  const actions = [...workflow.matchAll(/uses: (\S+)/g)].map((match) => match[1])
  assert.equal(actions.length, 5)
  for (const action of actions) assert.match(action, /^actions\/[a-z-]+@[0-9a-f]{40}$/)
  assert.doesNotMatch(workflow, /secrets\.|enablement: true/)
})

test('canonical and preview URLs use the project subpath or SITE_URL override', async () => {
  const root = `https://aleks.github.io/${app.id}/`
  assert.equal(app.siteURL, root)
  const base = (process.env.SITE_URL ?? root).replace(/\/?$/, '/')
  const html = await readFile(new URL('../dist/api.html', import.meta.url), 'utf8')
  assert.ok(html.includes(`rel="canonical" href="${base}api.html"`))
  assert.ok(html.includes(`property="og:image" content="${base}assets/screenshots/${app.preview}"`))
})
