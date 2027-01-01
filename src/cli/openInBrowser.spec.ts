import { beforeEach, describe, expect, it, vi } from 'vitest'

import { openInBrowser } from '@/cli/openInBrowser'

const { spawn, child } = vi.hoisted(() => {
  const child = { on: vi.fn(), unref: vi.fn() }
  return { child, spawn: vi.fn(() => child) }
})

vi.mock('node:child_process', () => ({ spawn }))

const URL_WITH_AMPERSANDS = 'https://accounts.example/auth?a=1&b=2;echo&c=$(x)'

describe('openInBrowser', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it.each([
    ['darwin', 'open', [URL_WITH_AMPERSANDS]],
    ['linux', 'xdg-open', [URL_WITH_AMPERSANDS]],
    ['freebsd', 'xdg-open', [URL_WITH_AMPERSANDS]],
    ['win32', 'rundll32', ['url.dll,FileProtocolHandler', URL_WITH_AMPERSANDS]]
  ])(
    'on %s runs %s with the address as one argument',
    (platform, command, args) => {
      openInBrowser(URL_WITH_AMPERSANDS, platform)

      expect(spawn).toHaveBeenCalledTimes(1)
      expect(spawn).toHaveBeenCalledWith(command, args, {
        detached: true,
        stdio: 'ignore'
      })
    }
  )

  it('never goes through a shell', () => {
    openInBrowser(URL_WITH_AMPERSANDS)

    expect(spawn.mock.calls[0][2]).not.toHaveProperty('shell')
  })

  it('does not wait for the browser, nor fail without one', () => {
    openInBrowser(URL_WITH_AMPERSANDS, 'linux')

    expect(child.unref).toHaveBeenCalled()
    const [event, onError] = child.on.mock.calls[0]
    expect(event).toBe('error')
    expect(() => onError(new Error('spawn xdg-open ENOENT'))).not.toThrow()
  })
})
