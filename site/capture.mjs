// Capture only an isolated fictional workspace; never attach to an existing app.
import { spawn } from 'node:child_process'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '../web/node_modules/playwright/index.mjs'

const directory = await mkdtemp(join(tmpdir(), 'tinydocs-site-capture-'))
const images = fileURLToPath(new URL('./screenshots/', import.meta.url))
const server = spawn(
  fileURLToPath(new URL('../tinydocs', import.meta.url)),
  ['-addr', '127.0.0.1:0', '-db', join(directory, 'capture.db')],
  { stdio: ['ignore', 'ignore', 'pipe'] },
)
let browser
async function stop() {
  if (!server.pid || server.exitCode !== null || server.signalCode !== null) return
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => server.kill('SIGKILL'), 3000),
      fail = setTimeout(() => {
        clean()
        reject(new Error('Capture server did not stop'))
      }, 6000)
    const clean = () => {
      clearTimeout(timeout)
      clearTimeout(fail)
    }
    server.once('exit', () => {
      clean()
      resolve()
    })
    server.kill('SIGTERM')
  })
}
try {
  const url = await new Promise((resolve, reject) => {
    let logs = ''
    const timer = setTimeout(() => {
      clean()
      reject(new Error('Capture startup timeout: ' + logs))
    }, 10000)
    const clean = () => {
      clearTimeout(timer)
      server.off('error', error)
      server.off('exit', exit)
      server.stderr.off('data', data)
    }
    const error = (e) => {
        clean()
        reject(e)
      },
      exit = (code) => error(new Error('Capture server exited ' + code)),
      data = (chunk) => {
        logs += chunk
        const match = logs.match(/http:\/\/[^\s]+/)
        if (match) {
          clean()
          resolve(match[0])
        }
      }
    server.once('error', error)
    server.once('exit', exit)
    server.stderr.on('data', data)
  })
  server.stderr.resume()
  const api = async (path, body, method = 'POST') => {
    const response = await fetch(url + '/api' + path, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (!response.ok) throw new Error(await response.text())
    return response.json()
  }
  const project = await api('/projects', { name: 'Engineering handbook' }),
    product = await api('/projects', { name: 'Product & design' })
  const create = (title, content = '', parent_id = null, kind = 'page', project_id = project.id) =>
    api('/nodes', { project_id, parent_id, kind, title, content })
  const guides = await create('Getting started', '', null, 'folder'),
    decisions = await create('Architecture & decisions', '', null, 'folder')
  await create(
    'Release checklist',
    '<h2>Ready to release?</h2><p>Verify the small things before making a big announcement.</p>',
    guides.id,
  )
  await create(
    'ADR 001 · Keep the system small',
    '<h2>Decision</h2><p>Choose clear boundaries and predictable saves.</p>',
    decisions.id,
  )
  await create(
    'A quieter knowledge workspace',
    '<h2>Our goal</h2><p>Make useful answers easy to find.</p>',
    null,
    'page',
    product.id,
  )
  let pageNode = await create(
    'Welcome to Northstar',
    '<h2>A clear place to start</h2><p>This is an isolated, fictional workspace created for documentation screenshots.</p><p>Keep useful explanations close to the work. Organize guides and decisions into a structure that makes sense to the next reader.</p><h3>A simple writing rhythm</h3><ol><li><p>Give the page one clear purpose.</p></li><li><p>Write the smallest useful explanation.</p></li><li><p>Save it, verify it, and link the next step.</p></li></ol><blockquote><p>Write for your future self. Make the next action obvious.</p></blockquote><h3>Choose the right document</h3><table><tbody><tr><th><p>Type</p></th><th><p>Use it for</p></th></tr><tr><td><p>Guide</p></td><td><p>A task with a clear outcome.</p></td></tr><tr><td><p>Decision</p></td><td><p>Context, alternatives, and trade-offs.</p></td></tr><tr><td><p>Reference</p></td><td><p>Precise facts you need to look up.</p></td></tr></tbody></table><p>Try <strong>emphasis</strong>, <em>a quieter aside</em>, or an inline <code>example</code>.</p>',
    guides.id,
  )
  await create(
    'Your first week',
    '<p>Meet the team, find a useful guide, and improve one sentence.</p>',
    pageNode.id,
  )
  pageNode = await api(
    '/nodes/' + pageNode.id,
    {
      ...pageNode,
      content:
        pageNode.content +
        '<hr><p><strong>Review note:</strong> This second version adds a small example of saved history.</p>',
    },
    'PATCH',
  )
  browser = await chromium.launch({ channel: 'chromium' })
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    colorScheme: 'light',
  })
  const page = await context.newPage(),
    errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await mkdir(images, { recursive: true })
  const shots = []
  async function capture(file, alt, caption) {
    await page.screenshot({
      path: join(images, file),
      fullPage: true,
      animations: 'disabled',
    })
    shots.push({ file, alt, caption })
  }
  await page.goto(url)
  await page.getByRole('heading', { name: 'Workspace', exact: true }).waitFor()
  // Show the hierarchy deliberately; a fresh browser now starts with branches closed.
  for (const name of [
    'Expand project Engineering handbook',
    'Expand project Product & design',
    'Expand Getting started',
    'Expand Architecture & decisions',
    'Expand Welcome to Northstar',
  ]) {
    await page.getByRole('button', { name, exact: true }).click()
  }
  await capture(
    '01-workspace.png',
    'TinyDocs workspace with Engineering handbook and Product & design projects.',
    'Projects and recently updated pages in a compact workspace.',
  )
  await page.goto(url + '/#/node/' + pageNode.id)
  await page.locator('article h2').waitFor()
  await capture(
    '02-reading.png',
    'A rich-text handbook page with headings, steps, a quote and a comparison table.',
    'Read structured content and browse related child pages.',
  )
  await page.getByRole('button', { name: 'History', exact: true }).click()
  await page.getByRole('button', { name: /Version 1/ }).click()
  await capture(
    '03-history.png',
    'Page history listing two saved revisions and a preview of version one.',
    'Preview saved versions before restoring content as a new revision.',
  )
  await page.getByRole('button', { name: 'Close history' }).click()
  await page.getByRole('button', { name: 'Edit page' }).click()
  await page.getByRole('textbox', { name: 'Page content' }).waitFor()
  await capture(
    '04-editor.png',
    'TinyDocs visual editor with title, formatting toolbar and editable document content.',
    'Edit directly with headings, lists, links, tables and code controls.',
  )
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  await page.getByRole('button', { name: 'Switch to dark mode' }).click()
  await page.getByRole('button', { name: 'Choose accent color' }).click()
  await page.getByRole('button', { name: 'Lavender', exact: true }).click()
  await capture(
    '05-dark.png',
    'The same handbook page in dark mode with a lavender accent.',
    'Choose a comfortable theme without changing document content.',
  )
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Open navigation' }).click()
  await capture(
    '06-mobile.png',
    'Mobile navigation showing nested folders and child pages in the dark theme.',
    'Browse the hierarchy on a narrow screen with explicit navigation controls.',
  )
  if (errors.length) throw new Error(errors.join('\n'))
  await writeFile(
    join(images, 'manifest.json'),
    JSON.stringify(
      {
        source: 'Isolated fictional workspace. No personal application data.',
        screenshots: shots,
      },
      null,
      2,
    ) + '\n',
  )
  console.log(`Captured ${shots.length} documentation screenshots`)
} finally {
  await browser?.close()
  await stop()
  await rm(directory, { recursive: true, force: true })
}
