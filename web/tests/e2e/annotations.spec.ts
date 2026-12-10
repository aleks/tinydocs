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
  await page.locator(`[data-annotation-block="${block}"]`).scrollIntoViewIfNeeded()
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
  const count = page
    .getByRole('button', { name: 'Annotations', exact: true })
    .locator('.annotation-count')
  await expect(count).toHaveText('0')
  await page.getByRole('button', { name: 'Add comment', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox', { name: 'Comment' }).fill('Which audience is this for?')
  await dialog.getByRole('button', { name: 'Save comment' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(count).toHaveText('1')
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
  await expect(count).toHaveText('1')
  await expect(marks).toHaveCount(0)
  await page.getByRole('button', { name: 'Annotations', exact: true }).click()
  await page
    .locator('.annotation-sidebar-item')
    .filter({ hasText: 'The audience is new contributors.' })
    .getByRole('button', { name: 'Open comment' })
    .click()
  await dialog.getByRole('button', { name: 'Reopen' }).click()
  await expect(marks).toHaveCount(1)
  await marks.click()
  page.once('dialog', (d) => d.accept())
  await dialog.getByRole('button', { name: 'Delete comment' }).click()
  await expect(marks).toHaveCount(0)
  await expect(count).toHaveText('0')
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
  await page.getByRole('button', { name: 'Annotations', exact: true }).click()
  await expect(page.getByRole('complementary', { name: 'Document annotations' })).toContainText(
    'Detached — passage changed',
  )
  await expect(page.getByRole('complementary', { name: 'Document annotations' })).toContainText(
    a.quote,
  )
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
  await page.getByRole('button', { name: 'Annotations', exact: true }).click()
  await page.getByRole('button', { name: 'Refresh annotations', exact: true }).click()
  await expect(page.getByRole('complementary', { name: 'Document annotations' })).toContainText(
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
  await expect(page.getByRole('button', { name: 'Add comment', exact: true })).toHaveCount(0)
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

for (const mobile of [false, true]) {
  test(`contextual action and expandable quote work deep in a long ${mobile ? 'mobile dark' : 'desktop light'} document`, async ({
    page,
    request,
  }, testInfo) => {
    const quote =
      'This detailed paragraph explains the choices that still need clarification before we publish the guide. ' +
      'Keep the reader focused on the important decisions while providing enough context to ask a useful question. '.repeat(
        20,
      )
    const intro = Array.from(
      { length: 40 },
      (_, i) =>
        `<p>Section ${i + 1}: A useful introduction with some context before the passage we want to annotate.</p>`,
    ).join('')
    const node = await seed(request, intro + `<p>${quote}</p>` + '<p>Closing notes.</p>'.repeat(30))
    await page.goto(`/#/node/${node.id}`)
    if (mobile) {
      await page.getByRole('button', { name: 'Switch to dark mode' }).click()
      await page.setViewportSize({ width: 320, height: 640 })
    }
    await expect(
      page.locator('.annotation-toolbar').getByRole('button', { name: 'Add comment', exact: true }),
    ).toHaveCount(0)
    await select(page, 40, 0, quote.length)
    const pill = page.getByRole('button', { name: 'Add comment', exact: true })
    await expect(pill).toBeInViewport()
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(1000)
    const near = () =>
      page.evaluate(() => {
        const rect = document.querySelector('.annotation-selection-action')!.getBoundingClientRect()
        const lines = Array.from(window.getSelection()!.getRangeAt(0).getClientRects()).filter(
          (r) => r.bottom > 0 && r.top < innerHeight,
        )
        return (
          rect.left >= 0 &&
          rect.right <= innerWidth &&
          rect.top >= 0 &&
          rect.bottom <= innerHeight &&
          lines.some((line) => Math.max(0, rect.top - line.bottom, line.top - rect.bottom) < 50)
        )
      })
    expect(await near()).toBeTruthy()
    await page.screenshot({ path: testInfo.outputPath('annotation-selection-pill.png') })
    await page.evaluate(() => window.scrollBy(0, 80))
    await expect(pill).toBeInViewport()
    expect(await near()).toBeTruthy()
    await page.evaluate(() => window.scrollTo(0, 0))
    await expect(pill).toHaveCount(0)
    await page.locator('[data-annotation-block="40"]').scrollIntoViewIfNeeded()
    await expect(pill).toBeInViewport()
    await page.keyboard.press('Tab')
    await expect(pill).toBeFocused()
    await page.keyboard.press('Enter')
    const dialog = page.getByRole('dialog')
    const input = dialog.getByRole('textbox', { name: 'Comment' })
    await expect(input).toBeFocused()
    await input.fill('Which of these decisions should we confirm first?')
    const focusStyle = await input.evaluate((el) => {
      const style = getComputedStyle(el)
      return { outline: style.outlineStyle, border: style.borderTopWidth, shadow: style.boxShadow }
    })
    expect(focusStyle.outline).toBe('none')
    expect(focusStyle.border).toBe('1px')
    expect(focusStyle.shadow).not.toBe('none')
    await expect(dialog.locator('q')).not.toHaveText(quote)
    await expect(dialog.getByRole('button', { name: 'More', exact: true })).toHaveAttribute(
      'aria-expanded',
      'false',
    )
    await page.screenshot({ path: testInfo.outputPath('annotation-compact-form.png') })
    await dialog.getByRole('button', { name: 'More', exact: true }).click()
    await expect(dialog.locator('q')).toHaveText(quote)
    await expect(input).toHaveValue('Which of these decisions should we confirm first?')
    await dialog.getByRole('button', { name: 'Less', exact: true }).click()
    await expect(dialog.locator('q')).not.toHaveText(quote)
    await dialog.getByRole('button', { name: 'Save comment' }).click()
    await expect(dialog).toHaveCount(0)
    const saved: AnnotatedDocumentData = await (await request.get(`/api/nodes/${node.id}`)).json()
    expect(saved.annotations).toHaveLength(1)
    expect(saved.annotations[0].quote).toBe(quote)
    expect(saved.annotations[0].body).toBe('Which of these decisions should we confirm first?')
  })
}

test('pointer selection reveals the pill on release and Escape dismisses it', async ({
  page,
  request,
}) => {
  const node = await seed(request, '<p>Select a few words in this passage to leave a comment.</p>')
  await page.goto(`/#/node/${node.id}`)
  const p = page.locator('[data-annotation-block="0"]')
  await p.waitFor()
  const rect = await p.boundingBox()
  expect(rect).not.toBeNull()
  await page.mouse.move(rect!.x + 1, rect!.y + 12)
  await page.mouse.down()
  await page.mouse.move(rect!.x + 100, rect!.y + 12, { steps: 10 })
  const pill = page.getByRole('button', { name: 'Add comment', exact: true })
  await expect(pill).toHaveCount(0)
  await page.mouse.up()
  await expect(pill).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(pill).toHaveCount(0)
})

test('right sidebar lists all annotations and jumps to exact open/resolved passages without changing them', async ({
  page,
  request,
}, testInfo) => {
  const content = Array.from(
    { length: 75 },
    (_, i) =>
      `<p>Important detail ${i}: This section explains a distinct decision for the reader.</p>`,
  ).join('')
  let node = await seed(request, content + '<p>Removed passage.</p>')
  const open = await addNote(request, node, 'Important detail 60', 'Review the later decision.')
  const resolved = await addNote(
    request,
    node,
    'Important detail 5:',
    'This decision has been addressed.',
  )
  expect(
    (
      await request.patch(`/api/annotations/${resolved.id}`, {
        data: { version: resolved.version, status: 'resolved' },
      })
    ).ok(),
  ).toBeTruthy()
  const detached = await addNote(
    request,
    node,
    'Removed passage.',
    'Keep this note after the passage changes.',
  )
  node = await (
    await request.patch(`/api/nodes/${node.id}`, { data: { version: node.version, content } })
  ).json()
  await page.goto(`/#/node/${node.id}`)
  const toggle = page.getByRole('button', { name: 'Annotations', exact: true })
  const actions = page.locator('.document-actions button')
  await expect(actions).toHaveCount(3)
  await expect(actions.nth(0)).toHaveAccessibleName('Rename or move')
  await expect(actions.nth(1)).toHaveAccessibleName('Annotations')
  await expect(actions.nth(2)).toHaveAccessibleName('Delete')
  await expect(toggle.locator('.annotation-count')).toHaveText('3')
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await toggle.click()
  const sidebar = page.getByRole('complementary', { name: 'Document annotations' })
  await expect(sidebar.locator('.annotation-sidebar-item')).toHaveCount(3)
  await expect(sidebar).toContainText('Resolved')
  await expect(sidebar).toContainText('Detached — passage changed')
  const layout = await page.locator('.annotated-document').evaluate((el) => {
    const sheet = el.querySelector('article')!.getBoundingClientRect()
    const aside = el.querySelector('aside')!.getBoundingClientRect()
    return sheet.right < aside.left && Math.abs(sheet.top - aside.top) < 2
  })
  expect(layout).toBeTruthy()
  await sidebar.getByRole('button', { name: `Go to annotation ${open.id}`, exact: true }).click()
  const target = page.locator(`[data-annotation-ids~="${open.id}"]`).first()
  await expect(target).toBeFocused()
  await expect(target).toBeInViewport()
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(1000)
  await expect(sidebar).toBeInViewport()
  await page.screenshot({ path: testInfo.outputPath('annotation-right-sidebar.png') })
  await sidebar
    .getByRole('button', { name: `Go to annotation ${resolved.id}`, exact: true })
    .click()
  await expect(page.locator(`[data-annotation-ids~="${resolved.id}"]`).first()).toBeFocused()
  await expect(page.locator(`[data-annotation-ids~="${resolved.id}"]`).first()).toBeInViewport()
  const before = await page.evaluate(() => scrollY)
  await sidebar
    .getByRole('button', { name: `Go to annotation ${detached.id}`, exact: true })
    .click()
  await expect(sidebar.getByRole('status')).toContainText('This annotation is detached')
  expect(await page.evaluate(() => scrollY)).toBe(before)
  const saved: Annotation = await (await request.get(`/api/annotations/${resolved.id}`)).json()
  expect(saved.status).toBe('resolved')
  await sidebar.getByRole('button', { name: 'Close annotations' }).click()
  await expect(sidebar).toHaveCount(0)
  await expect(toggle).toBeFocused()
  await expect(page.locator(`[data-annotation-ids~="${resolved.id}"]`)).toHaveCount(0)
  await toggle.click()
  await sidebar.getByRole('button', { name: `Go to annotation ${open.id}`, exact: true }).click()
  await expect(target).toBeFocused()
  await expect(target).toBeInViewport()
})

test('mobile annotations drawer traps focus, jumps to text and opens one comment popup at a time', async ({
  page,
  request,
}, testInfo) => {
  const node = await seed(
    request,
    '<p>Introduction.</p>'.repeat(40) + '<p>A specific passage near the end.</p>',
  )
  const note = await addNote(request, node, 'A specific passage', 'A question for the reader.')
  expect(
    (
      await request.patch(`/api/annotations/${note.id}`, {
        data: { version: note.version, status: 'resolved' },
      })
    ).ok(),
  ).toBeTruthy()
  await page.goto(`/#/node/${node.id}`)
  await page.getByRole('button', { name: 'Switch to dark mode' }).click()
  await page.setViewportSize({ width: 320, height: 640 })
  const toggle = page.getByRole('button', { name: 'Annotations', exact: true })
  await toggle.click()
  const drawer = page.getByRole('region', { name: 'Document annotations' })
  await expect(drawer.getByRole('button', { name: 'Close annotations' })).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(drawer.getByRole('button', { name: 'Open comment' })).toBeFocused()
  await page.screenshot({ path: testInfo.outputPath('annotation-drawer-dark-mobile.png') })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
  await drawer.getByRole('button', { name: `Go to annotation ${note.id}`, exact: true }).click()
  await expect(drawer).toHaveCount(0)
  const target = page.locator(`[data-annotation-ids~="${note.id}"]`).first()
  await expect(target).toBeFocused()
  await expect(target).toBeInViewport()
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await toggle.click()
  await drawer.getByRole('button', { name: 'Open comment' }).click()
  const popup = page.getByRole('dialog', { name: 'Annotation', exact: true })
  await expect(page.getByRole('dialog')).toHaveCount(1)
  await popup.getByRole('button', { name: 'Edit comment' }).click()
  await popup.getByRole('textbox', { name: 'Comment' }).fill('A draft answer.')
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(popup.getByRole('textbox', { name: 'Comment' })).toBeFocused()
  await page.setViewportSize({ width: 320, height: 640 })
  await expect(popup.getByRole('textbox', { name: 'Comment' })).toHaveValue('A draft answer.')
  await expect(page.getByRole('dialog')).toHaveCount(1)
  page.once('dialog', (dialog) => dialog.dismiss())
  await page.keyboard.press('Escape')
  await expect(popup).toBeVisible()
  page.once('dialog', (dialog) => dialog.accept())
  await page.keyboard.press('Escape')
  await expect(popup).toHaveCount(0)
  await expect(drawer).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(drawer).toHaveCount(0)
  await expect(toggle).toBeFocused()
})

test('Command+Enter creates and edits comments with validation and single-submit protection', async ({
  page,
  request,
}, testInfo) => {
  const node = await seed(request)
  await page.goto(`/#/node/${node.id}`)
  const toggle = page.getByRole('button', { name: 'Annotations', exact: true })
  const count = toggle.locator('.annotation-count')
  await select(page, 0, 6, 14)
  await expect(count).toHaveText('0')
  await page.getByRole('button', { name: 'Add comment', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Add comment', exact: true })
  const input = dialog.getByRole('textbox', { name: 'Comment' })
  let writes = 0
  page.on('request', (req) => {
    if (req.method() === 'POST' && new URL(req.url()).pathname === '/api/annotations') writes++
  })
  await input.press('Meta+Enter')
  await expect(dialog).toBeVisible()
  await input.fill('   ')
  await input.press('Meta+Enter')
  await expect(dialog).toBeVisible()
  expect(writes).toBe(0)
  await input.fill('First line')
  await input.press('Enter')
  await page.keyboard.insertText('Second line')
  await expect(input).toHaveValue('First line\nSecond line')
  expect(writes).toBe(0)
  let release!: () => void
  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/annotations', async (route) => {
    if (route.request().method() === 'POST') await pending
    await route.continue()
  })
  try {
    await input.press('Meta+Enter')
    await expect(input).toBeDisabled()
    await page.keyboard.press('Meta+Enter')
    await page.keyboard.press('Meta+Enter')
    await expect.poll(() => writes).toBe(1)
  } finally {
    release()
  }
  await expect(dialog).toHaveCount(0)
  await expect(count).toHaveText('1')
  let saved: AnnotatedDocumentData = await (await request.get(`/api/nodes/${node.id}`)).json()
  expect(saved.annotations).toHaveLength(1)
  expect(saved.annotations[0].body).toBe('First line\nSecond line')
  await page.locator('.annotation-highlight').click()
  const editDialog = page.getByRole('dialog', { name: 'Annotation', exact: true })
  await editDialog.getByRole('button', { name: 'Edit comment' }).click()
  await editDialog.getByRole('textbox', { name: 'Comment' }).fill('Edited using the shortcut.')
  await editDialog.getByRole('button', { name: 'Save comment' }).focus()
  await editDialog.getByRole('button', { name: 'Save comment' }).press('Meta+Enter')
  await expect(editDialog).toHaveCount(0)
  await expect(count).toHaveText('1')
  saved = await (await request.get(`/api/nodes/${node.id}`)).json()
  expect(saved.annotations[0].body).toBe('Edited using the shortcut.')
  expect(saved.annotations[0].version).toBe(2)
  expect(saved.version).toBe(1)
  await page.getByRole('button', { name: 'Switch to dark mode' }).click()
  await page.setViewportSize({ width: 320, height: 640 })
  await expect(count).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
  await page.screenshot({ path: testInfo.outputPath('annotation-count-dark-mobile.png') })
})
