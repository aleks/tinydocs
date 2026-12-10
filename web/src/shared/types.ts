export interface Project {
  id: number
  name: string
  tree_version?: number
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
  position?: number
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
export interface NodeMove {
  placement: 'before' | 'after' | 'inside' | 'root'
  target_id?: number
}
