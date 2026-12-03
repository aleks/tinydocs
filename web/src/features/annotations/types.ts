import type { DocNode } from '../../shared/types'

export interface AnnotationBlock {
  index: number
  text: string
}
export interface Annotation {
  id: number
  node_id: number
  body: string
  status: 'open' | 'resolved'
  quote: string
  prefix: string
  suffix: string
  block_index: number
  start: number
  end: number
  anchor_status: 'attached' | 'detached'
  created_version: number
  anchor_version: number
  version: number
  created_at: string
  updated_at: string
}
export interface AnnotatedDocumentData extends DocNode {
  annotations: Annotation[]
  annotation_blocks: AnnotationBlock[]
}
export interface AnnotationSelection {
  quote: string
  block_index: number
  start: number
}
