import type { DocNode } from '../../shared/types'

export function siblingOrder(a: DocNode, b: DocNode) {
  return (a.position ?? 0) - (b.position ?? 0) || a.id - b.id
}

export function ancestors(nodes: DocNode[], node: DocNode): DocNode[] {
  const result: DocNode[] = [],
    seen = new Set([node.id])
  let parent = nodes.find((n) => n.id === node.parent_id)
  while (parent && !seen.has(parent.id)) {
    result.unshift(parent)
    seen.add(parent.id)
    parent = nodes.find((n) => n.id === parent!.parent_id)
  }
  return result
}

export function parentOptions(nodes: DocNode[], node: DocNode): DocNode[] {
  return nodes.filter(
    (n) =>
      n.project_id === node.project_id &&
      n.id !== node.id &&
      !ancestors(nodes, n).some((a) => a.id === node.id),
  )
}

export function plainText(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  return doc.body.textContent || ''
}
