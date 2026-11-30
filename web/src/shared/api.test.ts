import { afterEach, expect, it, vi } from 'vitest'
import { api, APIError } from './api'

afterEach(() => vi.unstubAllGlobals())
it('preserves null parent when creating root pages', async () => {
  const fetcher = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }))
  vi.stubGlobal('fetch', fetcher)
  await api.createNode({ project_id: 1, parent_id: null, kind: 'page', title: 'Page', content: '' })
  expect(JSON.parse(fetcher.mock.calls[0][1].body).parent_id).toBeNull()
})
it('surfaces conflicts without retrying writes', async () => {
  const fetcher = vi.fn().mockResolvedValue(new Response('{"error":"changed"}', { status: 409 }))
  vi.stubGlobal('fetch', fetcher)
  await expect(api.renameProject(1, 'New')).rejects.toEqual(new APIError('changed', 409))
  expect(fetcher).toHaveBeenCalledTimes(1)
})
