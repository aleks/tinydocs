import type { DocNode, Project, Revision, Workspace } from './types'

export class APIError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message)
  }
}

export async function request<T>(
  path: string,
  method = 'GET',
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  })
  if (!response.ok) {
    let message = `Request failed (${response.status})`
    try {
      const data = await response.json()
      message = data.error || message
    } catch {
      /* non-JSON proxy error */
    }
    throw new APIError(message, response.status)
  }
  return (await response.json()) as T
}

export const api = {
  workspace: (signal?: AbortSignal) => request<Workspace>('/workspace', 'GET', undefined, signal),
  createProject: (name: string) => request<Project>('/projects', 'POST', { name }),
  renameProject: (id: number, name: string) => request(`/projects/${id}`, 'PATCH', { name }),
  deleteProject: (id: number) => request(`/projects/${id}`, 'DELETE'),
  createNode: (node: Pick<DocNode, 'project_id' | 'parent_id' | 'kind' | 'title' | 'content'>) =>
    request<DocNode>('/nodes', 'POST', node),
  updateNode: (node: DocNode) => request<DocNode>(`/nodes/${node.id}`, 'PATCH', node),
  deleteNode: (node: DocNode) => request(`/nodes/${node.id}?version=${node.version}`, 'DELETE'),
  revisions: (id: number, signal?: AbortSignal) =>
    request<Revision[]>(`/nodes/${id}/revisions`, 'GET', undefined, signal),
}
