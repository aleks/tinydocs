import type { DocNode, NodeMove, Project, Revision, Workspace } from './types'
import type {
  AnnotatedDocumentData,
  Annotation,
  AnnotationSelection,
} from '../features/annotations/types'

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
  moveNode: (node: DocNode, treeVersion: number, move: NodeMove) =>
    request<{ project: Project; nodes: DocNode[] }>(`/nodes/${node.id}/move`, 'POST', {
      version: node.version,
      tree_version: treeVersion,
      ...move,
    }),
  document: (id: number, signal?: AbortSignal) =>
    request<AnnotatedDocumentData>(`/nodes/${id}`, 'GET', undefined, signal),
  createAnnotation: (node: DocNode, selection: AnnotationSelection, body: string) =>
    request<Annotation>('/annotations', 'POST', {
      node_id: node.id,
      document_version: node.version,
      ...selection,
      body,
    }),
  updateAnnotation: (note: Annotation, changes: { body?: string; status?: 'open' | 'resolved' }) =>
    request<Annotation>(`/annotations/${note.id}`, 'PATCH', { version: note.version, ...changes }),
  deleteAnnotation: (note: Annotation) =>
    request(`/annotations/${note.id}?version=${note.version}&confirm=true`, 'DELETE'),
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
