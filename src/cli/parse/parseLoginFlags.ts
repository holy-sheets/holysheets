import { CliError } from '@/cli/errors/CliError'

export interface ParsedLoginFlags {
  clientFile?: string
  scopes: string[]
  port?: number
  timeoutSeconds?: number
  browser: boolean
}

const VALUE_FLAGS = new Set(['--client-file', '--scope', '--port', '--timeout'])
const BOOLEAN_FLAGS = new Set(['--no-browser'])

function toInteger(flag: string, value: string, min: number, max: number) {
  const number = Number(value)
  if (!/^\d+$/.test(value) || number < min || number > max) {
    throw new CliError(
      `Invalid value "${value}" for "${flag}". Expected a whole number from ${min} to ${max}.`
    )
  }
  return number
}

export function parseLoginFlags(args: string[]): ParsedLoginFlags {
  const flags: ParsedLoginFlags = { scopes: [], browser: true }

  for (let index = 0; index < args.length; index++) {
    const token = args[index]
    if (!token.startsWith('--')) {
      throw new CliError(`Unexpected positional argument "${token}".`)
    }
    const equalIndex = token.indexOf('=')
    const name = equalIndex === -1 ? token : token.slice(0, equalIndex)

    if (BOOLEAN_FLAGS.has(name)) {
      if (equalIndex !== -1) {
        throw new CliError(`"${name}" does not take a value.`)
      }
      flags.browser = false
      continue
    }
    if (!VALUE_FLAGS.has(name)) {
      throw new CliError(`Unknown option "${name}".`)
    }

    let value: string
    if (equalIndex !== -1) {
      value = token.slice(equalIndex + 1)
    } else {
      const next = args[index + 1]
      if (next === undefined || next.startsWith('--')) {
        throw new CliError(`Missing value for "${name}".`)
      }
      value = next
      index++
    }
    if (value === '') {
      throw new CliError(`Missing value for "${name}".`)
    }

    if (name === '--client-file') {
      flags.clientFile = value
    } else if (name === '--scope') {
      flags.scopes.push(value)
    } else if (name === '--port') {
      flags.port = toInteger(name, value, 1, 65535)
    } else {
      flags.timeoutSeconds = toInteger(name, value, 1, 3600)
    }
  }

  return flags
}
