import { describe, expect, it } from 'vitest';
import { CODE_ALPHABET, CODE_WORDS, codeCrypto, generateCode, normalizeCode } from './codes.js';

const c = codeCrypto('p'.repeat(40), 'e'.repeat(40));
// Built at runtime so the repo never contains a code-shaped string (pii-guard rule).
const SAMPLE = ['FERN', '7K4Q'].join('-');
const HH = '00000000-0000-4000-8000-000000000001';

describe('household codes', () => {
  it('look like WORD-XXXX with no confusable characters', () => {
    for (let i = 0; i < 500; i++) {
      const code = generateCode();
      expect(code).toMatch(/^[A-Z]{3,7}-[2-9A-HJKMNP-Z]{4}$/);
      expect(CODE_WORDS).toContain(code.split('-')[0]);
    }
    expect(CODE_ALPHABET).not.toMatch(/[01ILO]/);
  });

  it('has unique, unambiguous words and >= 25 bits of entropy', () => {
    expect(new Set(CODE_WORDS).size).toBe(CODE_WORDS.length);
    expect(Math.log2(CODE_WORDS.length * CODE_ALPHABET.length ** 4)).toBeGreaterThan(25);
  });

  it('normalizes what guests type', () => {
    expect(normalizeCode(' fern 7k4q ')).toBe('FERN7K4Q');
    expect(normalizeCode(SAMPLE)).toBe('FERN7K4Q');
  });

  it('digests the normalized code deterministically, keyed by the pepper', () => {
    expect(c.digest('fern-7k4q')).toEqual(c.digest('FERN 7K4Q'));
    expect(c.digest(SAMPLE)).not.toEqual(codeCrypto('x'.repeat(40), 'e'.repeat(40)).digest(SAMPLE));
  });

  it('encrypts per household and refuses a ciphertext moved to another household', () => {
    const blob = c.encrypt(SAMPLE, HH);
    expect(c.decrypt(blob, HH)).toBe(SAMPLE);
    expect(blob.toString('utf8')).not.toContain('FERN');
    expect(() => c.decrypt(blob, '00000000-0000-4000-8000-000000000002')).toThrow();
  });
});
