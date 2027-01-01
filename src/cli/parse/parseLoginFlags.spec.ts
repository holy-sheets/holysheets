import { describe, expect, it } from 'vitest'

import { CliError } from '@/cli/errors/CliError'
import { parseLoginFlags } from '@/cli/parse/parseLoginFlags'

describe('parseLoginFlags', () => {
  it('opens the browser and asks for nothing special by default', () => {
    expect(parseLoginFlags([])).toEqual({ scopes: [], browser: true })
  })

  it('reads every option, with a space or an equals sign', () => {
    expect(
      parseLoginFlags([
        '--client-file',
        './client.json',
        '--scope=drive.file',
        '--scope',
        'spreadsheets',
        '--port',
        '8085',
        '--timeout=60',
        '--no-browser'
      ])
    ).toEqual({
      clientFile: './client.json',
      scopes: ['drive.file', 'spreadsheets'],
      port: 8085,
      timeoutSeconds: 60,
      browser: false
    })
  })

  it('keeps an equals sign inside a value', () => {
    expect(parseLoginFlags(['--client-file=a=b.json']).clientFile).toBe(
      'a=b.json'
    )
  })

  it.each([
    [['client.json'], 'Unexpected positional argument "client.json".'],
    [['--client-id', 'x'], 'Unknown option "--client-id".'],
    [['--client-file'], 'Missing value for "--client-file".'],
    [['--client-file', '--no-browser'], 'Missing value for "--client-file".'],
    [['--scope='], 'Missing value for "--scope".'],
    [['--no-browser=yes'], '"--no-browser" does not take a value.'],
    [
      ['--port', '0'],
      'Invalid value "0" for "--port". Expected a whole number from 1 to 65535.'
    ],
    [
      ['--port', '70000'],
      'Invalid value "70000" for "--port". Expected a whole number from 1 to 65535.'
    ],
    [
      ['--port', '80.5'],
      'Invalid value "80.5" for "--port". Expected a whole number from 1 to 65535.'
    ],
    [
      ['--timeout', 'soon'],
      'Invalid value "soon" for "--timeout". Expected a whole number from 1 to 3600.'
    ]
  ])('rejects %j', (args, message) => {
    expect(() => parseLoginFlags(args)).toThrow(CliError)
    expect(() => parseLoginFlags(args)).toThrow(message)
  })
})
