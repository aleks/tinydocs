import { useEffect, useState } from 'react'

export const TREE_EXPANSION_KEY = 'tinydocs.sidebar.expanded.v1'
export type TreeKey = `project:${number}` | `node:${number}`

function readExpanded(): Set<TreeKey> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(TREE_EXPANSION_KEY) || '[]')
    if (Array.isArray(stored)) {
      return new Set(
        stored.filter(
          (key): key is TreeKey =>
            typeof key === 'string' &&
            /^(project|node):[1-9]\d*$/.test(key) &&
            Number.isSafeInteger(Number(key.split(':')[1])),
        ),
      )
    }
  } catch {
    // Missing, corrupt or blocked browser storage must not break navigation.
  }
  return new Set()
}

// Own expansion above recursive branches so collapsing an ancestor does not
// discard its descendants' choices when those components unmount.
export function useTreeExpansion() {
  const [expanded, setExpanded] = useState(readExpanded)

  useEffect(() => {
    try {
      localStorage.setItem(TREE_EXPANSION_KEY, JSON.stringify([...expanded].sort()))
    } catch {
      // Navigation still works in memory when storage is disabled or full.
    }
  }, [expanded])

  function toggle(key: TreeKey) {
    setExpanded((previous) => {
      const next = new Set(previous)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const expand = (keys: TreeKey[]) => setExpanded((old) => new Set([...old, ...keys]))
  return { expanded, toggle, expand }
}
