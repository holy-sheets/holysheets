import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

/** A random string that is safe in a URL: 43 characters, 256 bits. */
export function randomUrlSafeString(): string {
  return randomBytes(32).toString('base64url')
}

/** The S256 code challenge of a PKCE code verifier (RFC 7636). */
export function codeChallengeOf(codeVerifier: string): string {
  return createHash('sha256').update(codeVerifier).digest('base64url')
}

/** Compares two strings without leaking where they differ. */
export function sameSecret(a: string, b: string): boolean {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && timingSafeEqual(left, right)
}
