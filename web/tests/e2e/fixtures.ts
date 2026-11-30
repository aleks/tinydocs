import { test as base, expect, type Page } from 'playwright/test'
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const binary = fileURLToPath(new URL('../../../tinydocs', import.meta.url))

function start(server: ChildProcess): Promise<string> {
  return new Promise((resolve, reject) => {
    let logs = ''
    const timer = setTimeout(() => fail(new Error(`Server startup timeout: ${logs}`)), 10_000)
    const clean = () => {
      clearTimeout(timer)
      server.off('error', fail)
      server.off('exit', exit)
      server.stderr?.off('data', data)
    }
    const fail = (error: Error) => {
      clean()
      reject(error)
    }
    const exit = (code: number | null) => fail(new Error(`Server exited ${code}: ${logs}`))
    const data = (chunk: Buffer) => {
      logs += chunk.toString()
      const match = logs.match(/http:\/\/[^\s]+/)
      if (match) {
        clean()
        resolve(match[0])
      }
    }
    server.once('error', fail)
    server.once('exit', exit)
    server.stderr?.on('data', data)
  })
}

async function stop(server: ChildProcess) {
  if (!server.pid || server.exitCode !== null || server.signalCode !== null) return
  await new Promise<void>((resolve, reject) => {
    const clean = () => {
      clearTimeout(terminate)
      clearTimeout(kill)
      server.off('exit', exit)
    }
    const exit = () => {
      clean()
      resolve()
    }
    const terminate = setTimeout(() => server.kill('SIGKILL'), 3_000)
    const kill = setTimeout(() => {
      clean()
      reject(new Error('Server did not stop'))
    }, 6_000)
    server.once('exit', exit)
    server.kill('SIGTERM')
  })
}

export const test = base.extend<{ serverURL: string; runtimeErrors: void }>({
  // Playwright requires destructuring for fixtures without dependencies.
  // eslint-disable-next-line no-empty-pattern
  serverURL: async ({}, use) => {
    const directory = await mkdtemp(join(tmpdir(), 'tinydocs-e2e-'))
    const server = spawn(binary, ['-addr', '127.0.0.1:0', '-db', join(directory, 'test.db')], {
      stdio: ['ignore', 'ignore', 'pipe'],
    })
    try {
      const url = await start(server)
      server.stderr?.resume()
      await use(url)
    } finally {
      await stop(server)
      await rm(directory, { recursive: true, force: true })
    }
  },
  baseURL: async ({ serverURL }, use) => {
    await use(serverURL)
  },
  runtimeErrors: [
    async ({ context }, use) => {
      const errors: string[] = []
      const monitor = (page: Page) => page.on('pageerror', (error) => errors.push(error.message))
      context.pages().forEach(monitor)
      context.on('page', monitor)
      await use()
      context.off('page', monitor)
      expect(errors, 'Uncaught browser errors').toEqual([])
    },
    { auto: true },
  ],
})
export { expect } from 'playwright/test'
