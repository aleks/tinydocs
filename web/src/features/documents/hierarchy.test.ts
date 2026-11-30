import { describe, expect, it } from 'vitest'
import type { DocNode } from '../../shared/types'
import { ancestors, parentOptions, plainText } from './hierarchy'

const make = (id: number, parent_id: number | null, project_id = 1): DocNode => ({
  id,
  parent_id,
  project_id,
  kind: 'page',
  title: String(id),
  content: '',
  version: 1,
  updated_at: '',
})
describe('hierarchy', () => {
  const nodes = [make(1, null), make(2, 1), make(3, 2), make(4, null), make(5, null, 2)]
  it('orders ancestors from the project root', () =>
    expect(ancestors(nodes, nodes[2]).map((n) => n.id)).toEqual([1, 2]))
  it('excludes self, descendants and other projects from move targets', () =>
    expect(parentOptions(nodes, nodes[0]).map((n) => n.id)).toEqual([4]))
  it('tolerates invalid cycles in client input', () =>
    expect(ancestors([make(1, 2), make(2, 1)], make(1, 2))).toHaveLength(1))
  it('searches visible text, not markup', () =>
    expect(plainText('<h2>Hello &amp; welcome</h2>')).toBe('Hello & welcome'))
})
