import { DuplicatedHeaderError } from '@/errors/DuplicatedHeaderError'
import { InvalidHeaderError } from '@/errors/InvalidHeaderError'

/**
 * Prepares a header row to be written. The rules are the ones getHeaders()
 * applies when it reads a header row, so a sheet created with these headers
 * can always be read back.
 *
 * @throws {InvalidHeaderError} If a header is empty.
 * @throws {DuplicatedHeaderError} If a header is repeated.
 */
export function normalizeHeaders(
  sheetName: string,
  headers: readonly string[] = []
): string[] {
  const normalized = headers.map(header => header.trim())
  const seen = new Set<string>()
  for (const header of normalized) {
    if (header === '') {
      throw new InvalidHeaderError(sheetName)
    }
    if (seen.has(header)) {
      throw new DuplicatedHeaderError(sheetName, header)
    }
    seen.add(header)
  }
  return normalized
}
