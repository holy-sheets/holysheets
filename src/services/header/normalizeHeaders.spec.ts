import { describe, expect, it } from 'vitest'

import { DuplicatedHeaderError } from '@/errors/DuplicatedHeaderError'
import { InvalidHeaderError } from '@/errors/InvalidHeaderError'
import { normalizeHeaders } from '@/services/header/normalizeHeaders'

describe('normalizeHeaders', () => {
  it('trims every header', () => {
    expect(normalizeHeaders('Users', [' id', 'name ', '  e-mail  '])).toEqual([
      'id',
      'name',
      'e-mail'
    ])
  })

  it('is an empty list without headers', () => {
    expect(normalizeHeaders('Users')).toEqual([])
    expect(normalizeHeaders('Users', [])).toEqual([])
  })

  it('does not change the list it was given', () => {
    const headers = Object.freeze([' id '])

    expect(normalizeHeaders('Users', headers)).toEqual(['id'])
    expect(headers).toEqual([' id '])
  })

  it.each([[['id', '']], [['id', '   ']]])(
    'rejects an empty header',
    headers => {
      expect(() => normalizeHeaders('Users', headers)).toThrow(
        InvalidHeaderError
      )
    }
  )

  it('rejects a header that is repeated once trimmed', () => {
    expect(() => normalizeHeaders('Users', ['id', ' id'])).toThrow(
      DuplicatedHeaderError
    )
  })

  it('tells headers that differ in case apart, as reading does', () => {
    expect(normalizeHeaders('Users', ['id', 'ID'])).toEqual(['id', 'ID'])
  })
})
