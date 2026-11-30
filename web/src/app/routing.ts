export type View = { type: 'home' } | { type: 'project' | 'node'; id: number }
export function parseHash(hash: string): View {
  const match = /^#\/(project|node)\/([1-9]\d*)$/.exec(hash)
  if (!match || !Number.isSafeInteger(Number(match[2]))) return { type: 'home' }
  return { type: match[1] as 'project' | 'node', id: Number(match[2]) }
}
export function href(view: View): string {
  return view.type === 'home' ? '#/' : `#/${view.type}/${view.id}`
}
