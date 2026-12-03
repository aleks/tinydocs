import { test, expect } from './fixtures'
import type { APIRequestContext } from 'playwright/test'
import type { DocNode, Project, Revision } from '../../src/shared/types'

const flow =
  'flowchart TD\n  accTitle: Publishing workflow\n  A[Draft] --> B[Review]\n  B --> C[Published]'
const sequence =
  'sequenceDiagram\n  accTitle: Request sequence\n  Browser->>API: Save page\n  API-->>Browser: Saved'
function html(source: string) {
  return `<pre data-type="mermaid"><code>${source.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')}</code></pre>`
}
async function seed(request: APIRequestContext, content = '') {
  const projectResponse = await request.post('/api/projects', {
    data: { name: 'Diagram examples' },
  })
  expect(projectResponse.ok()).toBeTruthy()
  const project: Project = await projectResponse.json()
  const response = await request.post('/api/nodes', {
    data: { project_id: project.id, kind: 'page', title: 'System diagrams', content },
  })
  expect(response.ok()).toBeTruthy()
  return (await response.json()) as DocNode
}

test('insert, edit, save and restore Mermaid source with editor, reading and history previews', async ({
  page,
  request,
}, testInfo) => {
  const node = await seed(request)
  await page.goto(`/#/node/${node.id}`)
  await page.getByRole('button', { name: 'Edit page' }).click()
  await page.getByRole('button', { name: 'Insert Mermaid diagram', exact: true }).click()
  const input = page.getByRole('textbox', { name: 'Mermaid source', exact: true })
  // Toolbar focus is deferred by Tiptap. A real click waits for layout stability
  // before fill, so the queued editor focus cannot steal the test's text input.
  await input.click()
  await input.fill(flow)
  await expect(page.getByRole('img', { name: 'Publishing workflow', exact: true })).toBeVisible()
  await expect(page.locator('.mermaid-render-container')).toHaveCount(0)
  await page.screenshot({ path: testInfo.outputPath('mermaid-editor-light.png'), fullPage: true })
  await page.getByRole('button', { name: 'Save page', exact: true }).click()
  await expect(
    page.locator('article').getByRole('img', { name: 'Publishing workflow', exact: true }),
  ).toBeVisible()
  const saved: DocNode = await (await request.get(`/api/nodes/${node.id}`)).json()
  expect(saved.content).toContain('<pre data-type="mermaid"><code>')
  expect(saved.content).toContain('Publishing workflow')
  expect(saved.content).not.toMatch(/<svg|<img|<textarea|data:image/)
  await page.reload()
  await expect(
    page.locator('article').getByRole('img', { name: 'Publishing workflow' }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Edit page' }).click()
  await expect(input).toHaveValue(flow)
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()

  const updated = await request.patch(`/api/nodes/${node.id}`, {
    data: { version: saved.version, content: html(sequence) },
  })
  expect(updated.ok()).toBeTruthy()
  await page.reload()
  await expect(page.locator('article').getByRole('img', { name: 'Request sequence' })).toBeVisible()
  await page.getByRole('button', { name: 'History', exact: true }).click()
  await page.getByRole('button', { name: /Version 2/ }).click()
  await expect(
    page.getByRole('dialog').getByRole('img', { name: 'Publishing workflow' }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Restore to editor' }).click()
  await expect(input).toHaveValue(flow)
  await page.getByRole('button', { name: 'Save page', exact: true }).click()
  await expect(
    page.locator('article').getByRole('img', { name: 'Publishing workflow' }),
  ).toBeVisible()
  const revisions: Revision[] = await (await request.get(`/api/nodes/${node.id}/revisions`)).json()
  expect(revisions).toHaveLength(4)
  expect(revisions[0].version).toBe(4)
  expect(revisions[0].content).toContain('Publishing workflow')
})

test('diagram source is disabled during writes and preserved after version conflicts', async ({
  page,
  request,
}) => {
  const node = await seed(request, html(flow))
  await page.goto(`/#/node/${node.id}`)
  await page.getByRole('button', { name: 'Edit page' }).click()
  const input = page.getByRole('textbox', { name: 'Mermaid source', exact: true })
  await input.fill(sequence)
  const other = await request.patch(`/api/nodes/${node.id}`, {
    data: { version: node.version, title: 'A newer saved title' },
  })
  expect(other.ok()).toBeTruthy()
  let release!: () => void
  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  let writes = 0
  await page.route(`**/api/nodes/${node.id}`, async (route) => {
    if (route.request().method() === 'PATCH') {
      writes++
      await pending
    }
    await route.continue()
  })
  try {
    await page.getByRole('button', { name: 'Save page', exact: true }).click()
    await expect(input).toBeDisabled()
    await expect(page.getByRole('button', { name: 'Remove Mermaid diagram' })).toBeDisabled()
  } finally {
    release()
  }
  await expect(page.getByRole('alert')).toContainText('this document changed')
  await expect(input).toBeEnabled()
  await expect(input).toHaveValue(sequence)
  expect(writes).toBe(1)
  const current: DocNode = await (await request.get(`/api/nodes/${node.id}`)).json()
  expect(current.title).toBe('A newer saved title')
  expect(current.content).toBe(node.content)
})

test('syntax errors retain editable source and recover without losing surrounding content', async ({
  page,
  request,
}) => {
  const node = await seed(
    request,
    '<p>Keep this explanation.</p>' + html('flowchart TD\n  A[Unclosed'),
  )
  await page.goto(`/#/node/${node.id}`)
  await expect(page.locator('article .mermaid-error')).toContainText('Check the Mermaid syntax')
  await expect(page.locator('article')).toContainText('Keep this explanation.')
  await expect(page.locator('.mermaid-render-container')).toHaveCount(0)
  await page.getByRole('button', { name: 'Edit page' }).click()
  const input = page.getByRole('textbox', { name: 'Mermaid source', exact: true })
  await expect(input).toHaveValue('flowchart TD\n  A[Unclosed')
  await input.fill(flow)
  await expect(page.getByRole('img', { name: 'Publishing workflow' })).toBeVisible()
  await page.getByRole('button', { name: 'Save page', exact: true }).click()
  await expect(page.locator('article .mermaid-error')).toHaveCount(0)
  await expect(page.locator('article')).toContainText('Keep this explanation.')
  await expect(
    page.locator('article').getByRole('img', { name: 'Publishing workflow' }),
  ).toBeVisible()
})

test('untrusted diagram features never execute or fetch external resources', async ({
  page,
  request,
  serverURL,
}) => {
  const unsafe = [
    '%%{init: {"securityLevel":"loose","flowchart":{"htmlLabels":true}}}%%\nflowchart TD\n A[<img src="https://evil.example/x" onerror="window.mermaidExploit=true">]',
    'flowchart TD\n A@{img: "https://evil.example/image.png"}',
    'flowchart TD\n A --> B\n click A "javascript:window.mermaidExploit=true"',
    'flowchart TD\n classDef a fill:url(https://evil.example/x)',
    '---\nconfig:\n themeCSS: "@import https://evil.example/style"\n---\nflowchart TD\n A --> B',
    'flowchart TD\n A[' + 'x'.repeat(20_001) + ']',
    'flowchart TD\n A["$$x^2$$"] --> B',
  ]
  const node = await seed(
    request,
    unsafe.map(html).join('') + html(flow) + '<pre><code>Plain code stays plain.</code></pre>',
  )
  const external: string[] = []
  await page.route('**/*', (route) => {
    if (
      route
        .request()
        .url()
        .startsWith(serverURL + '/')
    )
      return route.continue()
    external.push(route.request().url())
    return route.abort()
  })
  await page.goto(`/#/node/${node.id}`)
  await expect(page.locator('article .mermaid-error')).toHaveCount(unsafe.length)
  await expect(
    page.locator('article').getByRole('img', { name: 'Publishing workflow' }),
  ).toBeVisible()
  await expect(
    page.locator('article svg,article iframe,article script,article foreignObject'),
  ).toHaveCount(0)
  await expect(page.locator('article img')).toHaveCount(1)
  await expect(page.getByText('Plain code stays plain.', { exact: true })).toBeVisible()
  expect(
    await page.evaluate(() => (window as Window & { mermaidExploit?: boolean }).mermaidExploit),
  ).toBeUndefined()
  expect(external).toEqual([])
})

test('supported diagram families render meaningful SVG image labels', async ({ page, request }) => {
  const examples = [
    ['flowchart TD\n A[Alpha] --> B[Beta]', 'Alpha'],
    ['sequenceDiagram\n Alice->>Bob: Hello', 'Alice'],
    [
      'classDiagram\n class Document {\n +String title\n +save()\n }\n Document --> Revision',
      'Document',
    ],
    ['stateDiagram-v2\n [*] --> Idle\n Idle --> Active', 'Idle'],
    ['stateDiagram\n [*] --> Waiting', 'Waiting'],
    ['erDiagram\n USER ||--o{ PAGE : writes', 'USER'],
    [
      'gantt\n title Release plan\n dateFormat YYYY-MM-DD\n section Build\n Implement :a1, 2026-12-01, 2d',
      'Implement',
    ],
    ['pie title Outcomes\n "Done" : 8\n "Pending" : 2', 'Done'],
    ['journey\n title First day\n section Setup\n Open docs: 5: Reader', 'Open docs'],
    [
      'gitGraph\n commit id: "First"\n branch feature\n checkout feature\n commit id: "Second"',
      'First',
    ],
    ['mindmap\n root((Knowledge))\n  Guides\n  Decisions', 'Knowledge'],
    ['timeline\n title Progress\n Monday : Plan\n Tuesday : Build', 'Monday'],
  ]
  const node = await seed(request, examples.map(([source]) => html(source)).join(''))
  await page.goto(`/#/node/${node.id}`)
  await expect(page.locator('article .mermaid-image')).toHaveCount(examples.length)
  await expect(page.locator('article .mermaid-error')).toHaveCount(0)
  const sources = await page
    .locator('article .mermaid-image')
    .evaluateAll((images) => images.map((image) => image.getAttribute('src') || ''))
  for (const [index, [, label]] of examples.entries()) {
    const svg = decodeURIComponent(sources[index].slice(sources[index].indexOf(',') + 1))
    expect(svg).toContain(label)
    expect(svg).not.toMatch(/<foreignObject|<script|<image\b/)
  }
})

test('rendering is lazy, follows dark mode and accents, and stays within mobile width', async ({
  page,
  request,
}, testInfo) => {
  const plain = await seed(request, '<p>No diagrams here.</p>')
  const diagram = await seed(request, html(flow))
  const chunks: string[] = []
  page.on('request', (req) => {
    if (/\/assets\/mermaid[^/]*\.js/.test(req.url())) chunks.push(req.url())
  })
  await page.goto(`/#/node/${plain.id}`)
  await expect(page.locator('article')).toContainText('No diagrams here.')
  expect(chunks).toHaveLength(0)
  await page.goto(`/#/node/${diagram.id}`)
  const image = page.locator('article').getByRole('img', { name: 'Publishing workflow' })
  await expect(image).toBeVisible()
  expect(chunks.length).toBeGreaterThan(0)
  let previous = await image.getAttribute('src')
  await page.getByRole('button', { name: 'Switch to dark mode' }).click()
  await expect.poll(() => image.getAttribute('src')).not.toBe(previous)
  for (const accent of ['Slate', 'Lavender', 'Clay', 'Sand', 'Sage']) {
    previous = await image.getAttribute('src')
    await page.getByRole('button', { name: 'Choose accent color' }).click()
    await page.getByRole('button', { name: accent, exact: true }).click()
    await expect.poll(() => image.getAttribute('src')).not.toBe(previous)
  }
  await page.screenshot({ path: testInfo.outputPath('mermaid-reading-dark.png'), fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
  await expect(image).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('mermaid-reading-mobile.png'), fullPage: true })
})
