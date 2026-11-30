export interface Project {
  id: number
  name: string
}
export interface DocNode {
  id: number
  project_id: number
  parent_id: number | null
  kind: 'page' | 'folder'
  title: string
  content: string
  version: number
  updated_at: string
}
export interface Revision {
  id: number
  node_id: number
  title: string
  content: string
  version: number
  created_at: string
}
export interface Workspace {
  projects: Project[]
  nodes: DocNode[]
}
