import { test, expect } from './fixtures'
import type { APIRequestContext, Page } from 'playwright/test'
import type { DocNode, Project, Revision } from '../../src/shared/types'
import type { AnnotatedDocumentData, Annotation } from '../../src/features/annotations/types'

async function seed(
  request: APIRequestContext,
  content = '<p>Hello <strong>😀 world</strong> &amp; friends.</p><p>Another paragraph for context.</p>',
) {
  const project: Project = await (
    await request.post('/api/projects', { data: { name: 'Annotation examples' } })
  ).json()
  const response = await request.post('/api/nodes', {
    data: { project_id: project.id, kind: 'page', title: 'Review this document', content },
  })
  expect(response.ok()).toBeTruthy()
  return (await response.json()) as DocNode
}
async function select(page: Page, block: number, start: number, end: number) {
  await page.locator(`[data-annotation-block="${block}"]`).waitFor()
  await page.evaluate(
    ({ block, start, end }) => {
      const root = document.querySelector(`[data-annotation-block="${block}"]`)!
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
      const range = document.createRange()
      let node: Node | null,
        offset = 0,
        started = false
      while ((node = walker.nextNode())) {
        const length = node.textContent!.length
        if (!started && start >= offset && start < offset + length) {
          range.setStart(node, start - offset)
          started = true
        }
        if (started && end <= offset + length) {
          range.setEnd(node, end - offset)
          break
        }
        offset += length
      }
      const selection = window.getSelection()!
      selection.removeAllRanges()
      selection.addRange(range)
      document.dispatchEvent(new Event('selectionchange'))
    },
    { block, start, end },
  )
  await expect(page.getByRole('button', { name: 'Add comment', exact: true })).toBeEnabled()
}
async function addNote(
  request: APIRequestContext,
  n: DocNode,
  quote = '😀 world',
  body = 'Which audience is this for?',
) {
  const r = await request.post('/api/annotations', {
    data: { node_id: n.id, document_version: n.version, quote, body },
  })
  expect(r.ok()).toBeTruthy()
  return (await r.json()) as Annotation
}

test('select formatted text, save, open, edit, resolve, reopen and delete a comment', async ({
  page,
  request,
}, testInfo) => {
  const node = await seed(request)
  await page.goto(`/#/node/${node.id}`)
  await select(page, 0, 6, 14)
  await page.getByRole('button', { name: 'Add comment', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox', { name: 'Comment' }).fill('Which audience is this for?')
  await dialog.getByRole('button', { name: 'Save comment' }).click()
  await expect(dialog).toHaveCount(0)
  const marks = page.locator('article .annotation-highlight')
  await expect(marks).toHaveCount(1)
  await expect(marks).toHaveText('😀 world')
  await page.reload()
  await expect(marks).toHaveCount(1)
  await marks.focus()
  await page.keyboard.press('Enter')
  await expect(dialog).toContainText('Which audience is this for?')
  await page.screenshot({ path: testInfo.outputPath('annotation-popup-light.png'), fullPage: true })
  await dialog.getByRole('button', { name: 'Edit comment' }).click()
  await dialog.getByRole('textbox', { name: 'Comment' }).fill('The audience is new contributors.')
  await dialog.getByRole('button', { name: 'Save comment' }).click()
  await marks.click()
  await expect(dialog).toContainText('The audience is new contributors.')
  await dialog.getByRole('button', { name: 'Resolve', exact: true }).click()
  await expect(marks).toHaveCount(0)
  await page.getByRole('checkbox', { name: 'Show resolved' }).check()
  await page.getByRole('button').filter({ hasText: 'The audience is new contributors.' }).click()
  await dialog.getByRole('button', { name: 'Reopen' }).click()
  await expect(marks).toHaveCount(1)
  await marks.click()
  page.once('dialog', (d) => d.accept())
  await dialog.getByRole('button', { name: 'Delete comment' }).click()
  await expect(marks).toHaveCount(0)
  const current: AnnotatedDocumentData = await (await request.get(`/api/nodes/${node.id}`)).json()
  expect(current.version).toBe(1)
  expect(current.content).toBe(node.content)
  expect(current.annotations).toEqual([])
  const revisions: Revision[] = await (await request.get(`/api/nodes/${node.id}/revisions`)).json()
  expect(revisions).toHaveLength(1)
})

test('annotations follow moved passages, detach conservatively and survive restoration and empty pages', async ({
  page,
  request,
}) => {
  let node = await seed(request)
  const a = await addNote(request, node)
  node = await (
    await request.patch(`/api/nodes/${node.id}`, {
      data: { version: node.version, content: '<p>New introduction.</p>' + node.content },
    })
  ).json()
  await page.goto(`/#/node/${node.id}`)
  await expect(page.locator('[data-annotation-block="1"] .annotation-highlight')).toHaveText(
    '😀 world',
  )
  node = await (
    await request.patch(`/api/nodes/${node.id}`, { data: { version: node.version, content: '' } })
  ).json()
  await page.reload()
  await expect(page.locator('.annotation-highlight')).toHaveCount(0)
  await page.getByRole('button', { name: 'Annotations (1)' }).click()
  await expect(page.getByRole('region', { name: 'Document annotations' })).toContainText(
    'Detached — passage changed',
  )
  await expect(page.getByRole('region', { name: 'Document annotations' })).toContainText(a.quote)
  const restored = await request.post(`/api/nodes/${node.id}/restore`, {
    data: { version: node.version, revision_version: 1 },
  })
  expect(restored.ok()).toBeTruthy()
  await page.reload()
  await expect(page.locator('.annotation-highlight')).toHaveText('😀 world')
  await page.getByRole('button', { name: 'History', exact: true }).click()
  await expect(page.getByRole('dialog').locator('.annotation-highlight')).toHaveCount(0)
})

test('agent-created notes and overlaps render safely in dark mobile view', async ({
  page,
  request,
}, testInfo) => {
  const node = await seed(request)
  await addNote(
    request,
    node,
    '😀 world',
    '<img src=https://evil.example/x onerror=alert(1)> What should this say?',
  )
  await addNote(request, node, 'world', 'A second note on the same passage.')
  await page.goto(`/#/node/${node.id}`)
  await page.getByRole('button', { name: 'Switch to dark mode' }).click()
  await page.setViewportSize({ width: 390, height: 844 })
  const overlap = page.getByRole('button', { name: 'Read 2 comments: world' })
  await expect(overlap).toBeVisible()
  await overlap.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('<img src=https://evil.example/x onerror=alert(1)>')
  await expect(dialog).toContainText('A second note on the same passage.')
  await expect(dialog.locator('img,script')).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
  await page.screenshot({
    path: testInfo.outputPath('annotation-popup-dark-mobile.png'),
    fullPage: true,
  })
  await page.setViewportSize({ width: 320, height: 480 })
  const fits = await dialog.evaluate((el) => {
    const rect = el.getBoundingClientRect()
    return rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight
  })
  expect(fits).toBeTruthy()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(overlap).toBeFocused()
})

test('conflicts preserve comment drafts, disable writes while pending, and never retry', async ({
  page,
  request,
}) => {
  const node = await seed(request)
  const note = await addNote(request, node)
  await page.goto(`/#/node/${node.id}`)
  await page.locator('.annotation-highlight').click()
  await page.getByRole('button', { name: 'Edit comment' }).click()
  await page.getByRole('textbox', { name: 'Comment' }).fill('My unsaved answer')
  const other = await request.patch(`/api/annotations/${note.id}`, {
    data: { version: note.version, body: 'A newer saved answer' },
  })
  expect(other.ok()).toBeTruthy()
  let release!: () => void
  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  let writes = 0
  await page.route(`**/api/annotations/${note.id}`, async (route) => {
    if (route.request().method() === 'PATCH') {
      writes++
      await pending
    }
    await route.continue()
  })
  try {
    await page.getByRole('button', { name: 'Save comment' }).click()
    await expect(page.getByRole('textbox', { name: 'Comment' })).toBeDisabled()
    await expect(
      page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }),
    ).toBeDisabled()
  } finally {
    release()
  }
  await expect(page.getByRole('alert')).toContainText('annotation changed')
  await expect(page.getByRole('textbox', { name: 'Comment' })).toHaveValue('My unsaved answer')
  expect(writes).toBe(1)
  page.once('dialog', (d) => d.dismiss())
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeVisible()
  page.once('dialog', (d) => d.accept())
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('button', { name: 'Annotations (1)' }).click()
  await page.getByRole('button', { name: 'Refresh annotations', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Document annotations' })).toContainText(
    'A newer saved answer',
  )
})

test('invalid selections are rejected and popup drafts survive focus refreshes', async ({
  page,
  request,
}) => {
  const node = await seed(request)
  await page.goto(`/#/node/${node.id}`)
  await page.locator('[data-annotation-block="0"]').waitFor()
  await page.evaluate(() => {
    const blocks = document.querySelectorAll('[data-annotation-block]')
    const range = document.createRange()
    range.setStart(blocks[0].firstChild!, 0)
    range.setEnd(blocks[1].firstChild!, 5)
    window.getSelection()!.removeAllRanges()
    window.getSelection()!.addRange(range)
    document.dispatchEvent(new Event('selectionchange'))
  })
  await expect(page.getByRole('button', { name: 'Add comment', exact: true })).toBeDisabled()
  await select(page, 0, 6, 14)
  await page.getByRole('button', { name: 'Add comment', exact: true }).click()
  await page.getByRole('textbox', { name: 'Comment' }).fill('Keep this draft')
  const other = await request.patch(`/api/nodes/${node.id}`, {
    data: { version: node.version, title: 'A newer page title' },
  })
  expect(other.ok()).toBeTruthy()
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(page.getByRole('textbox', { name: 'Comment' })).toHaveValue('Keep this draft')
  await page.getByRole('button', { name: 'Save comment' }).click()
  await expect(page.getByRole('alert')).toContainText('this document changed')
  await expect(page.getByRole('textbox', { name: 'Comment' })).toHaveValue('Keep this draft')
})

test('editor saves keep annotation markup out of content and history', async ({
  page,
  request,
}) => {
  const node = await seed(request)
  await addNote(request, node)
  await page.goto(`/#/node/${node.id}`)
  await expect(page.locator('.annotation-highlight')).toHaveText('😀 world')
  await page.getByRole('button', { name: 'Edit page' }).click()
  await expect(
    page.locator('.ProseMirror .annotation-highlight,[data-annotation-block]'),
  ).toHaveCount(0)
  const paragraph = page.locator('.ProseMirror p').last()
  await paragraph.click()
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await page.keyboard.insertText('A new paragraph.')
  await page.getByRole('button', { name: 'Save page', exact: true }).click()
  await expect(page.locator('.annotation-highlight')).toHaveText('😀 world')
  const current: AnnotatedDocumentData = await (await request.get(`/api/nodes/${node.id}`)).json()
  expect(current.version).toBe(2)
  expect(current.content).toContain('A new paragraph.')
  expect(current.content).not.toMatch(/annotation-highlight|data-annotation|Which audience/)
  expect(current.annotations).toHaveLength(1)
  expect(current.annotations[0].anchor_version).toBe(2)
  await page.getByRole('button', { name: 'History', exact: true }).click()
  await expect(page.getByRole('dialog').locator('.annotation-highlight')).toHaveCount(0)
})
