import { test, expect } from './fixtures'
import type { APIRequestContext, Locator, Page } from 'playwright/test'
import type { DocNode, Project } from '../../src/shared/types'

async function seed(request: APIRequestContext) {
  const project: Project = await (
    await request.post('/api/projects', { data: { name: 'Tree editing' } })
  ).json()
  async function create(title: string, parent_id: number | null = null, kind = 'page') {
    const r = await request.post('/api/nodes', {
      data: {
        project_id: project.id,
        parent_id,
        kind,
        title,
        content: kind === 'page' ? '<p>Keep this passage.</p>' : '',
      },
    })
    expect(r.ok()).toBeTruthy()
    return (await r.json()) as DocNode
  }
  const a = await create('Zulu'),
    b = await create('Alpha'),
    c = await create('Middle')
  const child = await create('Child', a.id)
  return { project, a, b, c, child, create }
}
function navigation(page: Page) {
  const nav = page.getByRole('navigation', { name: 'Main navigation' })
  const link = (name: string) => nav.getByRole('link', { name, exact: true })
  const row = (name: string) => link(name).locator('..')
  return { nav, link, row }
}
async function drag(
  page: Page,
  source: Locator,
  target: Locator,
  zone: 'before' | 'after' | 'inside' | 'root',
  during?: () => Promise<void>,
) {
  const a = await source.boundingBox(),
    b = await target.boundingBox()
  expect(a).toBeTruthy()
  expect(b).toBeTruthy()
  await page.mouse.move(a!.x + 40, a!.y + a!.height / 2)
  await page.mouse.down()
  await page.mouse.move(a!.x + 45, a!.y + a!.height / 2, { steps: 5 })
  const x = b!.x + 60,
    y = b!.y + (zone === 'before' ? 2 : zone === 'after' ? b!.height - 2 : b!.height / 2)
  await page.mouse.move(x, y, { steps: 12 })
  await page.mouse.move(x + 1, y)
  await during?.()
  await page.mouse.up()
}

test('drag insertion lines persist sibling order; center drops nest subtrees and project drops return to root', async ({
  page,
  request,
}, testInfo) => {
  const { project, a } = await seed(request)
  await page.goto(`/#/project/${project.id}`)
  const { nav, link, row } = navigation(page)
  await nav.getByRole('button', { name: 'Expand project Tree editing', exact: true }).click()
  await nav.getByRole('button', { name: 'Expand Zulu', exact: true }).click()
  await drag(page, link('Middle'), row('Zulu'), 'before', async () => {
    await expect(row('Zulu').locator('..')).toHaveClass(/drop-before/)
    await page.screenshot({ path: testInfo.outputPath('tree-insertion-line.png') })
  })
  await expect(nav.locator('ul.tree > li > .tree-row > a')).toHaveText(['Middle', 'Zulu', 'Alpha'])
  await page.reload()
  await expect(nav.locator('ul.tree > li > .tree-row > a')).toHaveText(['Middle', 'Zulu', 'Alpha'])
  await drag(page, link('Middle'), row('Zulu'), 'after', async () => {
    await expect(row('Zulu').locator('..')).toHaveClass(/drop-after/)
  })
  await expect(nav.locator('ul.tree > li > .tree-row > a')).toHaveText(['Zulu', 'Middle', 'Alpha'])
  await drag(page, link('Zulu'), row('Alpha'), 'inside', async () => {
    await expect(row('Alpha').locator('..')).toHaveClass(/drop-inside/)
  })
  await expect(nav.locator('ul.tree > li > .tree-row > a')).toHaveText(['Middle', 'Alpha'])
  await expect(link('Zulu')).toBeVisible()
  await expect(link('Child')).toBeVisible()
  let node: DocNode = await (await request.get(`/api/nodes/${a.id}`)).json()
  expect(node.parent_id).not.toBeNull()
  expect(node.content).toBe('<p>Keep this passage.</p>')
  await drag(page, link('Zulu'), row('Child'), 'inside')
  node = await (await request.get(`/api/nodes/${a.id}`)).json()
  expect(node.version).toBe(2)
  await drag(page, link('Zulu'), row('Tree editing'), 'root')
  await expect(nav.locator('ul.tree > li > .tree-row > a')).toHaveText(['Middle', 'Alpha', 'Zulu'])
  await expect(link('Child')).toBeVisible()
  await page.reload()
  await expect(nav.locator('ul.tree > li > .tree-row > a')).toHaveText(['Middle', 'Alpha', 'Zulu'])
})

test('right-click and keyboard menus create children, reorder and preserve confirmation dialogs', async ({
  page,
  request,
}) => {
  const { project, a } = await seed(request)
  await page.goto(`/#/project/${project.id}`)
  const { nav, link } = navigation(page)
  await nav.getByRole('button', { name: 'Expand project Tree editing', exact: true }).click()
  await link('Zulu').click({ button: 'right' })
  let menu = page.getByRole('menu', { name: 'Actions for Zulu' })
  await expect(menu.getByRole('menuitem', { name: 'New page inside' })).toBeFocused()
  await menu.getByRole('menuitem', { name: 'New folder inside' }).click()
  let dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox').fill('Nested folder')
  await dialog.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(link('Nested folder')).toBeVisible()
  const projectData = await (await request.get(`/api/projects/${project.id}`)).json()
  expect(projectData.nodes.find((n: DocNode) => n.title === 'Nested folder').parent_id).toBe(a.id)
  await link('Nested folder').focus()
  await page.keyboard.press('Shift+F10')
  menu = page.getByRole('menu', { name: 'Actions for Nested folder' })
  await page.keyboard.press('End')
  await expect(menu.getByRole('menuitem', { name: 'Delete', exact: true })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  await expect(link('Nested folder')).toBeFocused()
  await nav.getByRole('button', { name: 'Actions for Alpha', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Move up', exact: true }).click()
  await expect(nav.locator('ul.tree > li > .tree-row > a')).toHaveText(['Alpha', 'Zulu', 'Middle'])
  await link('Alpha').click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'New page inside' }).click()
  dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox').fill('Nested page')
  await dialog.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(link('Nested page')).toBeVisible()
  await link('Nested page').click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Delete', exact: true }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(link('Nested page')).toBeVisible()
})

test('stale trees reject moves without retries, pending moves and editing protect state', async ({
  page,
  request,
}) => {
  const { project, create } = await seed(request)
  await page.goto(`/#/project/${project.id}`)
  const { nav, link, row } = navigation(page)
  await nav.getByRole('button', { name: 'Expand project Tree editing', exact: true }).click()
  await create('External change')
  let writes = 0
  page.on('request', (req) => {
    if (req.url().endsWith('/move') && req.method() === 'POST') writes++
  })
  await drag(page, link('Middle'), row('Zulu'), 'before')
  await expect(page.getByRole('alert')).toContainText('document tree changed')
  expect(writes).toBe(1)
  await expect(nav.locator('ul.tree > li > .tree-row > a')).toHaveText(['Zulu', 'Alpha', 'Middle'])
  await page.getByRole('button', { name: 'Retry', exact: true }).click()
  await expect(link('External change')).toBeVisible()
  await link('Zulu').click()
  await page.getByRole('button', { name: 'Edit page', exact: true }).click()
  await drag(page, link('Middle'), row('Alpha'), 'inside')
  await expect(page.getByRole('alert')).toContainText('Finish editing')
  expect(writes).toBe(1)
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  let release!: () => void
  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/nodes/*/move', async (route) => {
    await pending
    await route.continue()
  })
  try {
    await drag(page, link('Middle'), row('Alpha'), 'inside')
    await expect(nav.getByRole('button', { name: 'Actions for Alpha', exact: true })).toBeDisabled()
    await expect(link('Middle')).toHaveAttribute('draggable', 'false')
    await expect.poll(() => writes).toBe(2)
  } finally {
    release()
  }
  await expect(nav.getByRole('button', { name: 'Collapse Alpha', exact: true })).toBeVisible()
})

test('mobile dark actions menu stays onscreen and supports touch-style child creation', async ({
  page,
  request,
}, testInfo) => {
  const { project } = await seed(request)
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto(`/#/project/${project.id}`)
  await page.getByRole('button', { name: 'Open navigation', exact: true }).click()
  await page.getByRole('button', { name: 'Switch to dark mode' }).click()
  const { nav } = navigation(page)
  await nav.getByRole('button', { name: 'Actions for project Tree editing', exact: true }).click()
  const menu = page.getByRole('menu')
  await expect(menu).toBeVisible()
  const rect = await menu.boundingBox()
  expect(rect!.x).toBeGreaterThanOrEqual(0)
  expect(rect!.x + rect!.width).toBeLessThanOrEqual(320)
  await page.screenshot({ path: testInfo.outputPath('tree-menu-dark-mobile.png') })
  await page.getByRole('menuitem', { name: 'New folder inside' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.getByRole('dialog').getByRole('textbox').fill('Root folder')
  await page.getByRole('dialog').getByRole('button', { name: 'Create', exact: true }).click()
  await expect(nav.getByRole('link', { name: 'Root folder', exact: true })).toBeVisible()
  const saved = await (await request.get(`/api/projects/${project.id}`)).json()
  expect(saved.nodes.find((n: DocNode) => n.title === 'Root folder').parent_id).toBeNull()
})
