import { test, expect } from './fixtures'
import type { APIRequestContext } from 'playwright/test'
import type { DocNode, Project } from '../../src/shared/types'

async function seed(request: APIRequestContext, name = 'Engineering') {
  const p = await request.post('/api/projects', { data: { name } })
  expect(p.ok()).toBeTruthy()
  const project: Project = await p.json()
  const n = await request.post('/api/nodes', {
    data: {
      project_id: project.id,
      parent_id: null,
      kind: 'page',
      title: 'Getting started',
      content: '<h2>Welcome aboard</h2><p>Everything you need to begin.</p>',
    },
  })
  expect(n.ok()).toBeTruthy()
  const node: DocNode = await n.json()
  return { project, node }
}

test('create projects, folders, pages and nested child pages through the UI', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Create your first project' }).click()
  await page.getByLabel('Project name').fill('Engineering')
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Engineering', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'New folder', exact: true }).click()
  await page.getByLabel('Title', { exact: true }).fill('Guides')
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Guides', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'New page', exact: true }).click()
  await page.getByLabel('Title', { exact: true }).fill('Setup')
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Setup', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'New child page' }).click()
  await page.getByLabel('Title', { exact: true }).fill('Troubleshooting')
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toContainText(
    'Engineering/Guides/Setup/Troubleshooting',
  )
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Troubleshooting', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Cancel', exact: true })).toBeFocused()
  await page.getByRole('button', { name: 'Delete permanently' }).click()
  await expect(page.getByRole('heading', { name: 'Setup', exact: true })).toBeVisible()
})

test('rich text persists, search finds body text and history restores as a new version', async ({
  page,
  request,
}) => {
  const { node } = await seed(request)
  await page.goto(`/#/node/${node.id}`)
  await page.getByRole('button', { name: 'Edit page' }).click()
  const content = page.getByRole('textbox', { name: 'Page content' })
  await content.fill('A durable decision')
  await content.press('ControlOrMeta+a')
  await page.getByRole('button', { name: 'Bold', exact: true }).click()
  await page.getByRole('button', { name: 'Save page', exact: true }).click()
  await expect(page.locator('article strong')).toHaveText('A durable decision')
  await page.reload()
  await expect(page.locator('article strong')).toHaveText('A durable decision')
  await page.getByRole('button', { name: 'History', exact: true }).click()
  await page.getByRole('button', { name: /Version 1/ }).click()
  await expect(page.getByRole('dialog')).toContainText('Welcome aboard')
  await page.getByRole('button', { name: 'Restore to editor' }).click()
  await page.getByRole('button', { name: 'Save page', exact: true }).click()
  await expect(page.locator('article h2')).toHaveText('Welcome aboard')
  await expect(page.getByText(/Version 3/, { exact: false })).toBeVisible()
  await page.getByRole('textbox', { name: 'Search documentation' }).fill('Everything you need')
  await expect(page.getByRole('heading', { name: 'Search results' })).toBeVisible()
  await expect(page.locator('.document-list')).toContainText('Getting started')
})

test('stale editors preserve their content and reject conflicting saves', async ({
  page,
  request,
}) => {
  const { node } = await seed(request)
  await page.goto(`/#/node/${node.id}`)
  await page.getByRole('button', { name: 'Edit page' }).click()
  await page.getByRole('textbox', { name: 'Page content' }).fill('My unsaved draft')
  const response = await request.patch(`/api/nodes/${node.id}`, {
    data: { ...node, content: '<p>Another editor saved this</p>' },
  })
  expect(response.ok()).toBeTruthy()
  await page.getByRole('button', { name: 'Save page', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('this document changed')
  await expect(page.getByRole('textbox', { name: 'Page content' })).toHaveText('My unsaved draft')
  page.once('dialog', (dialog) => dialog.dismiss())
  await page.getByRole('link', { name: /Overview/ }).click()
  await expect(page.getByRole('textbox', { name: 'Page content' })).toHaveText('My unsaved draft')
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  await page.reload()
  await expect(page.locator('article')).toContainText('Another editor saved this')
})

test('move excludes descendants, nonempty delete is blocked, and navigation supports browser history', async ({
  page,
  request,
}) => {
  const { project, node } = await seed(request)
  const result = await request.post('/api/nodes', {
    data: {
      project_id: project.id,
      parent_id: node.id,
      kind: 'page',
      title: 'Nested',
      content: '',
    },
  })
  const child: DocNode = await result.json()
  await page.goto(`/#/node/${node.id}`)
  await page.getByRole('button', { name: 'Rename or move' }).click()
  await expect(page.getByRole('tree', { name: 'Location' }).getByRole('treeitem')).toHaveCount(1)
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(page.getByRole('dialog')).toContainText('contains child items')
  await expect(page.getByRole('button', { name: 'Delete permanently' })).toBeDisabled()
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  await page
    .locator('.document-list')
    .getByRole('link', { name: /Nested/ })
    .click()
  await expect(page).toHaveURL(new RegExp(`#/node/${child.id}$`))
  await page.goBack()
  await expect(page.getByRole('heading', { name: 'Getting started', exact: true })).toBeVisible()
  await page.goForward()
  await expect(page.getByRole('heading', { name: 'Nested', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Rename or move' }).click()
  await page.getByRole('treeitem', { name: 'Project root', exact: true }).click()
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).not.toContainText(
    'Getting started',
  )
})

test('appearance persists for every palette and mobile layout handles long names', async ({
  page,
  request,
}) => {
  const { node } = await seed(
    request,
    'A very long project name that should never overflow a narrow mobile viewport',
  )
  await page.goto(`/#/node/${node.id}`)
  await page.getByRole('button', { name: 'Switch to dark mode' }).click()
  for (const color of ['Sage', 'Slate', 'Lavender', 'Clay', 'Sand']) {
    await page.getByRole('button', { name: 'Choose accent color' }).click()
    await page.getByRole('button', { name: color, exact: true }).click()
    await expect(page.locator('html')).toHaveAttribute('data-accent', color.toLowerCase())
  }
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(page.locator('html')).toHaveAttribute('data-accent', 'sand')
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
  await page.getByRole('button', { name: 'Open navigation' }).click()
  await expect(page.getByRole('textbox', { name: 'Search documentation' })).toBeVisible()
  await page.getByRole('button', { name: 'Close navigation', exact: true }).click()
  await page.getByRole('button', { name: 'Edit page' }).click()
  await expect(page.getByRole('textbox', { name: 'Page content' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
})

test('tables and tasks survive editor round trips; unsafe HTML is inert', async ({
  page,
  request,
}) => {
  const { node } = await seed(request)
  await request.patch(`/api/nodes/${node.id}`, {
    data: {
      ...node,
      content:
        '<p onclick="window.unsafe=true">Safe</p><script>window.unsafe=true</script><a href="javascript:window.unsafe=true">Unsafe link</a>',
    },
  })
  await page.goto(`/#/node/${node.id}`)
  await expect(page.locator('article script')).toHaveCount(0)
  expect(
    await page.evaluate(() => (window as Window & { unsafe?: boolean }).unsafe),
  ).toBeUndefined()
  await page.getByRole('button', { name: 'Edit page' }).click()
  const content = page.getByRole('textbox', { name: 'Page content' })
  await content.fill('A checklist')
  await page.getByRole('button', { name: 'Task list', exact: true }).click()
  await content.press('End')
  await content.press('Enter')
  await content.press('Enter')
  await page.getByRole('button', { name: 'Insert table', exact: true }).click()
  await expect(content.locator('table')).toHaveCount(1)
  await page.getByRole('button', { name: 'Save page', exact: true }).click()
  await expect(page.locator('article table')).toHaveCount(1)
  await expect(page.locator('article input[type="checkbox"]')).toBeDisabled()
  await page.getByRole('button', { name: 'Edit page' }).click()
  await expect(content.locator('table')).toHaveCount(1)
  await expect(content.locator('ul[data-type="taskList"]')).toHaveCount(1)
})

test('headings, links and code can be formatted directly and saved with the keyboard', async ({
  page,
  request,
}, testInfo) => {
  const { node } = await seed(request)
  await page.goto(`/#/node/${node.id}`)
  await page.screenshot({ path: testInfo.outputPath('reading-light.png'), fullPage: true })
  await page.getByRole('button', { name: 'Edit page' }).click()
  const content = page.getByRole('textbox', { name: 'Page content' })
  await content.fill('A helpful reference')
  await content.press('ControlOrMeta+a')
  await page.getByLabel('Text style').selectOption('2')
  await page.getByRole('button', { name: 'Insert link', exact: true }).click()
  await page.getByRole('textbox', { name: 'Link URL' }).fill('https://example.com/guide')
  await page.getByRole('button', { name: 'Apply', exact: true }).click()
  await page.keyboard.press('ControlOrMeta+s')
  await expect(page.locator('article h2 a')).toHaveAttribute('href', 'https://example.com/guide')
  await page.getByRole('button', { name: 'Edit page' }).click()
  await content.fill('go run .')
  await page.getByRole('button', { name: 'Code block', exact: true }).click()
  await page.getByRole('button', { name: 'Switch to dark mode' }).click()
  await page.screenshot({ path: testInfo.outputPath('editor-dark.png'), fullPage: true })
  await page.keyboard.press('ControlOrMeta+s')
  await expect(page.locator('article pre code')).toHaveText('go run .')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  )
  await page.screenshot({ path: testInfo.outputPath('reading-mobile-dark.png'), fullPage: true })
})
