import { test, expect } from './fixtures'
import type { APIRequestContext } from 'playwright/test'
import type { DocNode, Project } from '../../src/shared/types'

async function createProject(request: APIRequestContext, name: string) {
  const response = await request.post('/api/projects', { data: { name } })
  expect(response.ok()).toBeTruthy()
  return (await response.json()) as Project
}
async function createNode(
  request: APIRequestContext,
  project: Project,
  title: string,
  parent_id: number | null,
  kind: 'page' | 'folder' = 'folder',
) {
  const response = await request.post('/api/nodes', {
    data: {
      project_id: project.id,
      title,
      parent_id,
      kind,
      content: kind === 'page' ? '<p>Keep this page content intact.</p>' : '',
    },
  })
  expect(response.ok()).toBeTruthy()
  return (await response.json()) as DocNode
}

test('browse and search exact move destinations, select with the keyboard, and save only on explicit submission', async ({
  page,
  request,
}, testInfo) => {
  const project = await createProject(request, 'Engineering')
  const inbox = await createNode(request, project, 'Drafts', null)
  const platform = await createNode(request, project, 'Platform', null)
  const api = await createNode(request, project, 'API', platform.id)
  const destination = await createNode(request, project, 'Reference', api.id, 'page')
  const research = await createNode(request, project, 'Research', null)
  await createNode(request, project, 'Reference', research.id, 'page')
  const moving = await createNode(request, project, 'Release notes', inbox.id, 'page')
  const child = await createNode(request, project, 'Excluded child', moving.id, 'page')
  const other = await createProject(request, 'Other project')
  await createNode(request, other, 'External reference', null)
  const writes: string[] = []
  page.on('request', (req) => {
    if (req.method() === 'PATCH' && req.url().endsWith(`/api/nodes/${moving.id}`))
      writes.push(req.url())
  })

  await page.goto(`/#/node/${moving.id}`)
  await page.getByRole('button', { name: 'Rename or move', exact: true }).click()
  const dialog = page.getByRole('dialog'),
    tree = dialog.getByRole('tree', { name: 'Location' })
  await expect(tree.getByRole('treeitem', { name: 'Drafts', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  for (const name of ['Release notes', 'Excluded child', 'External reference'])
    await expect(tree.getByRole('treeitem', { name, exact: true })).toHaveCount(0)
  await expect(tree.getByRole('treeitem', { name: 'Platform', exact: true })).toHaveAttribute(
    'aria-expanded',
    'false',
  )
  await tree.getByRole('button', { name: 'Expand location Platform', exact: true }).click()
  await expect(tree.getByRole('treeitem', { name: 'API', exact: true })).toHaveAttribute(
    'aria-expanded',
    'false',
  )
  expect(writes).toHaveLength(0)
  const search = dialog.getByRole('textbox', { name: 'Search locations' })
  await search.fill('nowhere matches')
  await expect(dialog.getByText(/No matching locations/)).toBeVisible()
  await expect(tree.getByRole('treeitem', { name: 'Project root', exact: true })).toBeVisible()
  await search.fill('Reference')
  await expect(tree.getByRole('treeitem', { name: 'Reference', exact: true })).toHaveCount(2)
  const target = tree
    .getByRole('treeitem', { name: 'Reference', exact: true })
    .filter({ has: page.getByTitle('Engineering / Platform / API / Reference', { exact: true }) })
  await search.press('Enter')
  await expect(target).toBeFocused()
  await expect(dialog).toBeVisible()
  await expect(target).toHaveAttribute('aria-selected', 'false')
  await target.press('Space')
  await expect(target).toHaveAttribute('aria-selected', 'true')
  await expect(dialog.locator('.location-selection')).toContainText(
    'Engineering / Platform / API / Reference',
  )
  expect(writes).toHaveLength(0)
  await page.screenshot({ path: testInfo.outputPath('location-browser-light.png'), fullPage: true })
  await target.press('Tab')
  await expect(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(dialog.getByRole('button', { name: 'Save changes', exact: true })).toBeFocused()
  await dialog.getByRole('button', { name: 'Save changes', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toContainText(
    'Platform/API/Reference/Release notes',
  )
  const saved: DocNode = await (await request.get(`/api/nodes/${moving.id}`)).json()
  expect(saved).toMatchObject({
    parent_id: destination.id,
    content: moving.content,
    version: moving.version + 1,
  })
  expect(writes).toHaveLength(1)
  const preservedChild: DocNode = await (await request.get(`/api/nodes/${child.id}`)).json()
  expect(preservedChild.parent_id).toBe(moving.id)

  await page.getByRole('button', { name: 'Rename or move', exact: true }).click()
  const current = tree.getByRole('treeitem', { name: 'Reference', exact: true })
  await expect(current).toHaveAttribute('aria-selected', 'true')
  await current.focus()
  await current.press('Home')
  const root = tree.getByRole('treeitem', { name: 'Project root', exact: true })
  await expect(root).toBeFocused()
  await root.press('Enter')
  expect(writes).toHaveLength(1)
  await dialog.getByRole('button', { name: 'Save changes', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  const atRoot: DocNode = await (await request.get(`/api/nodes/${moving.id}`)).json()
  expect(atRoot.parent_id).toBeNull()
  expect(writes).toHaveLength(2)
})

test('long nested destinations remain selectable in a narrow dark-mode dialog', async ({
  page,
  request,
}, testInfo) => {
  const project = await createProject(
    request,
    'A long project name for reviewing exact destinations on a narrow mobile screen',
  )
  let parent: DocNode | null = null
  const path = [project.name]
  for (let index = 1; index <= 5; index++) {
    const title = `Level ${index} — useful context with a deliberately long location name`
    const next = await createNode(
      request,
      project,
      title,
      parent?.id ?? null,
      index % 2 ? 'folder' : 'page',
    )
    parent = next
    path.push(title)
  }
  const destination = await createNode(
    request,
    project,
    'Final destination — technical references and operational documentation',
    parent!.id,
    'page',
  )
  path.push(destination.title)
  const moving = await createNode(request, project, 'A page to organize', parent!.id, 'page')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => localStorage.setItem('theme', 'dark'))
  await page.goto(`/#/node/${moving.id}`)
  await page.getByRole('button', { name: 'Rename or move', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('treeitem', { name: parent!.title, exact: true })).toBeInViewport()
  await dialog.getByRole('textbox', { name: 'Search locations' }).fill('Final destination')
  const target = dialog.getByRole('treeitem', { name: destination.title, exact: true })
  await target.click()
  await expect(dialog.locator('.location-selection')).toContainText(path.join(' / '))
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
  expect(
    await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth),
  ).toBeTruthy()
  await page.screenshot({
    path: testInfo.outputPath('location-browser-mobile-dark.png'),
    fullPage: true,
  })
  await dialog.getByRole('button', { name: 'Save changes', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  const saved: DocNode = await (await request.get(`/api/nodes/${moving.id}`)).json()
  expect(saved.parent_id).toBe(destination.id)
  expect(saved.content).toBe(moving.content)
})
