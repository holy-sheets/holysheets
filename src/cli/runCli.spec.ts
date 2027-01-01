import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { CliError } from '@/cli/errors/CliError'
import { runCli } from '@/cli/runCli'
import { parseReadFlags } from '@/cli/parse/parseReadFlags'
import { readCliConfig } from '@/cli/config/readCliConfig'
import { normalizeReadCommand } from '@/cli/normalize/normalizeReadCommand'
import { runReadCommand } from '@/cli/commands/runReadCommand'
import { serializeOutput } from '@/cli/output/serializeOutput'
import { writeOutput } from '@/cli/output/writeOutput'
import { parseLoginFlags } from '@/cli/parse/parseLoginFlags'
import { runLoginCommand } from '@/cli/commands/runLoginCommand'
import { runLogoutCommand } from '@/cli/commands/runLogoutCommand'

vi.mock('@/cli/parse/parseReadFlags', () => ({
  parseReadFlags: vi.fn()
}))

vi.mock('@/cli/config/readCliConfig', () => ({
  readCliConfig: vi.fn()
}))

vi.mock('@/cli/normalize/normalizeReadCommand', () => ({
  normalizeReadCommand: vi.fn()
}))

vi.mock('@/cli/commands/runReadCommand', () => ({
  runReadCommand: vi.fn()
}))

vi.mock('@/cli/output/serializeOutput', () => ({
  serializeOutput: vi.fn()
}))

vi.mock('@/cli/output/writeOutput', () => ({
  writeOutput: vi.fn()
}))

vi.mock('@/cli/parse/parseLoginFlags', () => ({
  parseLoginFlags: vi.fn()
}))

vi.mock('@/cli/commands/runLoginCommand', () => ({
  runLoginCommand: vi.fn()
}))

vi.mock('@/cli/commands/runLogoutCommand', () => ({
  runLogoutCommand: vi.fn()
}))

function flushActions() {
  return new Promise(resolve => setTimeout(resolve, 0))
}

describe('runCli', () => {
  const defaultParsedFlags = {
    skipSheetValidation: false,
    pretty: false,
    select: [],
    omit: [],
    schemaBlocks: [],
    whereBlocks: []
  }

  const defaultNormalizedCommand = {
    source: 'google-sheets' as const,
    operation: 'find-many' as const,
    spreadsheetId: 'id',
    sheet: 'pokemon',
    headerRow: 1,
    skipSheetValidation: false,
    format: 'json' as const,
    output: './out.json',
    pretty: false,
    select: [],
    omit: [],
    where: {}
  }

  let stderrSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    process.exitCode = undefined

    stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)

    vi.mocked(parseReadFlags).mockReturnValue(defaultParsedFlags)
    vi.mocked(readCliConfig).mockReturnValue({})
    vi.mocked(normalizeReadCommand).mockReturnValue(defaultNormalizedCommand)
    vi.mocked(runReadCommand).mockResolvedValue([{ name: 'Bulbasaur' }])
    vi.mocked(serializeOutput).mockReturnValue('SERIALIZED')
    vi.mocked(writeOutput).mockImplementation(() => undefined)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.clearAllMocks()
  })

  it('runs implicit source command and pipelines parse -> normalize -> run -> output', async () => {
    runCli(['read', 'find-many', '--sheet', 'pokemon'])
    await flushActions()

    expect(parseReadFlags).toHaveBeenCalledWith(['--sheet', 'pokemon'])
    expect(readCliConfig).toHaveBeenCalledWith(undefined)
    expect(normalizeReadCommand).toHaveBeenCalledWith({
      operation: 'find-many',
      flags: defaultParsedFlags,
      config: {}
    })
    expect(runReadCommand).toHaveBeenCalledWith(defaultNormalizedCommand)
    expect(serializeOutput).toHaveBeenCalledWith(defaultNormalizedCommand, [
      { name: 'Bulbasaur' }
    ])
    expect(writeOutput).toHaveBeenCalledWith('SERIALIZED', './out.json')
  })

  it('runs explicit source command with group=read', async () => {
    runCli(['google-sheets', 'read', 'find-first', '--sheet', 'pokemon'])
    await flushActions()

    expect(parseReadFlags).toHaveBeenCalledWith(['--sheet', 'pokemon'])
    expect(normalizeReadCommand).toHaveBeenCalledWith(
      expect.objectContaining({
        operation: 'find-first'
      })
    )
  })

  it('reports invalid command group for explicit source', async () => {
    runCli(['google-sheets', 'write', 'find-many'])
    await flushActions()

    expect(stderrSpy).toHaveBeenCalledWith(
      'Invalid command group "write" for source "google-sheets". Use "read".\n'
    )
    expect(process.exitCode).toBe(1)
  })

  it('reports invalid operation', async () => {
    runCli(['read', 'invalid-op'])
    await flushActions()

    expect(stderrSpy).toHaveBeenCalledWith(
      expect.stringContaining('Invalid read command "invalid-op".')
    )
    expect(process.exitCode).toBe(1)
  })

  it('handles CliError inside command execution', async () => {
    vi.mocked(parseReadFlags).mockImplementationOnce(() => {
      throw new CliError('bad flags', 2)
    })

    runCli(['read', 'find-many', '--sheet', 'pokemon'])
    await flushActions()

    expect(stderrSpy).toHaveBeenCalledWith('bad flags\n')
    expect(process.exitCode).toBe(2)
  })

  it('handles regular Error inside command execution', async () => {
    vi.mocked(runReadCommand).mockRejectedValueOnce(
      new Error('unexpected boom')
    )

    runCli(['read', 'find-many', '--sheet', 'pokemon'])
    await flushActions()

    expect(stderrSpy).toHaveBeenCalledWith('unexpected boom\n')
    expect(process.exitCode).toBe(1)
  })

  it('handles unknown thrown values inside command execution', async () => {
    vi.mocked(runReadCommand).mockRejectedValueOnce('boom')

    runCli(['read', 'find-many', '--sheet', 'pokemon'])
    await flushActions()

    expect(stderrSpy).toHaveBeenCalledWith('Unexpected CLI error.\n')
    expect(process.exitCode).toBe(1)
  })

  describe('commands that do not exist', () => {
    let logSpy: ReturnType<typeof vi.spyOn>

    beforeEach(() => {
      logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
    })

    afterEach(() => {
      logSpy.mockRestore()
    })

    it('reports an unknown command with exit code 1', () => {
      runCli(['logn'])

      expect(stderrSpy).toHaveBeenCalledWith(
        'Unknown command "logn". Run "holysheets --help" to see the commands.\n'
      )
      expect(process.exitCode).toBe(1)
      expect(runLoginCommand).not.toHaveBeenCalled()
    })

    it('shows the help when no command is given', () => {
      runCli([])

      const printed = logSpy.mock.calls.map(call => String(call[0])).join('\n')
      expect(printed).toContain('login')
      expect(printed).toContain('read <operation>')
      expect(stderrSpy).not.toHaveBeenCalled()
      expect(process.exitCode).toBeUndefined()
    })

    it.each([['--help'], ['--version']])(
      'answers %s without complaining',
      flag => {
        runCli([flag])

        expect(logSpy).toHaveBeenCalled()
        expect(stderrSpy).not.toHaveBeenCalled()
        expect(process.exitCode).toBeUndefined()
      }
    )
  })

  describe('login and logout', () => {
    const loginFlags = { scopes: [], browser: true }
    let stdoutSpy: ReturnType<typeof vi.spyOn>

    beforeEach(() => {
      stdoutSpy = vi
        .spyOn(process.stdout, 'write')
        .mockImplementation(() => true)
      vi.mocked(parseLoginFlags).mockReturnValue(loginFlags)
      vi.mocked(runLoginCommand).mockResolvedValue('Signed in.')
      vi.mocked(runLogoutCommand).mockResolvedValue('Signed out.')
    })

    it('runs login with its flags and prints the result', async () => {
      runCli(['login', '--client-file', 'client.json', '--no-browser'])
      await flushActions()

      expect(parseLoginFlags).toHaveBeenCalledWith([
        '--client-file',
        'client.json',
        '--no-browser'
      ])
      expect(runLoginCommand).toHaveBeenCalledWith(loginFlags)
      expect(stdoutSpy).toHaveBeenCalledWith('Signed in.\n')
      expect(process.exitCode).toBeUndefined()
    })

    it('accepts every login option', async () => {
      runCli([
        'login',
        '--scope',
        'drive.file',
        '--scope=spreadsheets',
        '--port',
        '8085',
        '--timeout',
        '60'
      ])
      await flushActions()

      expect(runLoginCommand).toHaveBeenCalledTimes(1)
      expect(stderrSpy).not.toHaveBeenCalled()
    })

    it('reports a failed login on stderr with exit code 1', async () => {
      vi.mocked(runLoginCommand).mockRejectedValue(
        new Error('The sign-in was cancelled in the browser.')
      )

      runCli(['login'])
      await flushActions()

      expect(stderrSpy).toHaveBeenCalledWith(
        'The sign-in was cancelled in the browser.\n'
      )
      expect(stdoutSpy).not.toHaveBeenCalled()
      expect(process.exitCode).toBe(1)
    })

    it('reports invalid login flags', async () => {
      vi.mocked(parseLoginFlags).mockImplementation(() => {
        throw new CliError('Invalid value "0" for "--port".')
      })

      runCli(['login', '--port', '0'])
      await flushActions()

      expect(stderrSpy).toHaveBeenCalledWith(
        'Invalid value "0" for "--port".\n'
      )
      expect(runLoginCommand).not.toHaveBeenCalled()
      expect(process.exitCode).toBe(1)
    })

    it('reports an option without its value', async () => {
      runCli(['login', '--port'])
      await flushActions()

      expect(stderrSpy).toHaveBeenCalledWith(
        'option `--port <number>` value is missing\n'
      )
      expect(runLoginCommand).not.toHaveBeenCalled()
      expect(process.exitCode).toBe(1)
    })

    it('reports an option that does not exist', async () => {
      runCli(['login', '--client-id', 'abc'])
      await flushActions()

      expect(stderrSpy).toHaveBeenCalledWith('Unknown option `--clientId`\n')
      expect(runLoginCommand).not.toHaveBeenCalled()
      expect(process.exitCode).toBe(1)
    })

    it('runs logout and prints the result', async () => {
      runCli(['logout'])
      await flushActions()

      expect(runLogoutCommand).toHaveBeenCalledWith()
      expect(stdoutSpy).toHaveBeenCalledWith('Signed out.\n')
      expect(process.exitCode).toBeUndefined()
    })

    it('rejects arguments after logout', async () => {
      runCli(['logout', 'now'])
      await flushActions()

      expect(runLogoutCommand).not.toHaveBeenCalled()
      expect(stderrSpy).toHaveBeenCalledWith('Unexpected argument "now".\n')
      expect(process.exitCode).toBe(1)
    })

    it('reports a failed logout', async () => {
      vi.mocked(runLogoutCommand).mockRejectedValue(new Error('EACCES'))

      runCli(['logout'])
      await flushActions()

      expect(stderrSpy).toHaveBeenCalledWith('EACCES\n')
      expect(process.exitCode).toBe(1)
    })
  })
})
