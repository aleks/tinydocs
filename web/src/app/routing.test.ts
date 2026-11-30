import { describe, expect, it } from 'vitest'
import { href, parseHash } from './routing'

describe('routing', () => {
  it('round trips deep links', () => {
    expect(parseHash(href({ type: 'node', id: 42 }))).toEqual({ type: 'node', id: 42 })
    expect(parseHash('#/project/3')).toEqual({ type: 'project', id: 3 })
  })
  it.each(['', '#/', '#/node/0', '#/node/-2', '#/node/1/no', '#/node/99999999999999999999'])(
    'handles malformed route %s',
    (hash) => {
      expect(parseHash(hash)).toEqual({ type: 'home' })
    },
  )
})
