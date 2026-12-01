import { test, expect } from './fixtures'
import { TREE_EXPANSION_KEY } from '../../src/app/useTreeExpansion'
import type { DocNode, Project } from '../../src/shared/types'

test('sidebar starts collapsed and remembers nested expansion across navigation and reloads', async ({
  page,
  request,
}) => {
  const projectResponse = await request.post('/api/projects', { data: { name: 'Engineering' } })
  expect(projectResponse.ok()).toBeTruthy()
  const project: Project = await projectResponse.json()
  async function create(title: string, parent_id: number | null, kind: 'page' | 'folder') {
    const response = await request.post('/api/nodes', {
      data: { project_id: project.id, parent_id, kind, title, content: '' },
    })
    expect(response.ok()).toBeTruthy()
    return (await response.json()) as DocNode
  }
  const folder = await create('Guides', null, 'folder')
  const parent = await create('Getting started', folder.id, 'page')
  const child = await create('Installation', parent.id, 'page')
  await page.goto(`/#/node/${child.id}`)
  const nav = page.getByRole('navigation', { name: 'Main navigation' })
  const button = (name: string) => nav.getByRole('button', { name, exact: true })
  const childLink = nav.getByRole('link', { name: 'Installation', exact: true })
  await expect(page.getByRole('heading', { name: 'Installation', exact: true })).toBeVisible()
  await expect(button('Expand project Engineering')).toHaveAttribute('aria-expanded', 'false')
  await expect(nav.getByRole('link', { name: 'Guides', exact: true })).toHaveCount(0)
  await button('Expand project Engineering').focus()
  await page.keyboard.press('Enter')
  await expect(button('Expand Guides')).toHaveAttribute('aria-expanded', 'false')
  await button('Expand Guides').focus()
  await page.keyboard.press('Space')
  await expect(button('Expand Getting started')).toHaveAttribute('aria-expanded', 'false')
  await button('Expand Getting started').click()
  await expect(childLink).toBeVisible()
  await button('Collapse Guides').click()
  await expect(childLink).toHaveCount(0)
  await expect
    .poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), TREE_EXPANSION_KEY))
    .toEqual([`node:${parent.id}`, `project:${project.id}`].sort())
  await page.reload()
  await expect(button('Expand Guides')).toHaveAttribute('aria-expanded', 'false')
  await button('Expand Guides').click()
  await expect(childLink).toBeVisible()
  await nav.getByRole('link', { name: 'Overview', exact: false }).click()
  await expect(page.getByRole('heading', { name: 'Workspace', exact: true })).toBeVisible()
  await expect(childLink).toBeVisible()
  await button('Collapse project Engineering').click()
  await page.reload()
  await expect(button('Expand project Engineering')).toHaveAttribute('aria-expanded', 'false')
  await button('Expand project Engineering').click()
  await expect(childLink).toBeVisible()
  await button('Collapse Getting started').click()
  await page.reload()
  await expect(button('Expand Getting started')).toHaveAttribute('aria-expanded', 'false')
  await expect(childLink).toHaveCount(0)
})
