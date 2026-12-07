import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  hkdfSync,
  randomBytes,
  randomInt,
} from 'node:crypto';

/**
 * Household codes: WORD-XXXX, a word plus 4 characters. ~26 bits of entropy; lookups are rate-limited.
 * Never stored in plaintext: an HMAC digest for lookup and an AES-256-GCM ciphertext (bound to
 * the household id) so admins can reprint slips. See ADR-0006.
 */
const WORDS = [
  'ACORN',
  'ALDER',
  'AMBER',
  'ASPEN',
  'BADGER',
  'BASIL',
  'BERRY',
  'BIRCH',
  'BLOOM',
  'BRAMBLE',
  'BROOK',
  'CEDAR',
  'CLOVER',
  'COMET',
  'COPPER',
  'CORAL',
  'CRANE',
  'CREEK',
  'CRICKET',
  'DAISY',
  'DELTA',
  'DEW',
  'DUSK',
  'EMBER',
  'FALCON',
  'FAWN',
  'FERN',
  'FIG',
  'FINCH',
  'FIREFLY',
  'FLINT',
  'FROST',
  'GLADE',
  'GLOW',
  'GROVE',
  'HAZEL',
  'HERON',
  'HOLLY',
  'HONEY',
  'IVY',
  'JUNIPER',
  'KESTREL',
  'LANTERN',
  'LARK',
  'LAUREL',
  'LILAC',
  'LINDEN',
  'LOTUS',
  'MAPLE',
  'MARSH',
  'MEADOW',
  'MINT',
  'MOSS',
  'MOTH',
  'NECTAR',
  'NUTMEG',
  'OAK',
  'OLIVE',
  'OPAL',
  'ORCHID',
  'OTTER',
  'OWL',
  'PEBBLE',
  'PINE',
  'PLUM',
  'POPPY',
  'QUAIL',
  'RAVEN',
  'REED',
  'RIDGE',
  'ROBIN',
  'ROWAN',
  'SAGE',
  'SPARROW',
  'SPRUCE',
  'STONE',
  'SUMAC',
  'SWIFT',
  'TANSY',
  'THISTLE',
  'THYME',
  'TIDE',
  'TULIP',
  'VALE',
  'WALNUT',
  'WILLOW',
  'WREN',
  'YARROW',
  'ZEPHYR',
  'BEACON',
  'CANYON',
  'CINDER',
  'DRIFT',
  'ECHO',
  'FJORD',
  'GALE',
  'HARBOR',
  'ISLE',
  'JADE',
  'KELP',
  'LAGOON',
  'MESA',
  'NOVA',
  'ORBIT',
  'PRISM',
  'QUARTZ',
  'RIVER',
  'SPROUT',
  'TERRA',
  'UMBER',
  'VIOLET',
  'WHEAT',
  'AURORA',
  'BLAZE',
  'CLOUD',
  'DUNE',
  'FLARE',
  'GEM',
  'HALO',
  'IRIS',
  'JASPER',
  'LUNAR',
  'MAGPIE',
  'NEON',
  'PULSE',
  'SOLAR',
  'STRIPE',
  'TEMPO',
] as const;
/** No 0/O, 1/I/L: nothing a guest can misread off a printed slip. */
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const SUFFIX_LEN = 4;

export const CODE_WORDS: readonly string[] = WORDS;
export const CODE_ALPHABET = ALPHABET;

export function generateCode(): string {
  const word = WORDS[randomInt(WORDS.length)]!;
  let suffix = '';
  for (let i = 0; i < SUFFIX_LEN; i++) suffix += ALPHABET[randomInt(ALPHABET.length)];
  return `${word}-${suffix}`;
}

/** What a guest types or scans → canonical form ("fern 7k4q" → "FERN7K4Q"). */
export function normalizeCode(input: string): string {
  return input
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 32);
}

export interface CodeCrypto {
  digest(code: string): Buffer;
  encrypt(code: string, householdId: string): Buffer;
  decrypt(blob: Buffer, householdId: string): string;
}

/** Full 128-bit GCM tag, pinned so a truncated tag can never verify. */
const TAG_LEN = 16;

const derive = (secret: string, purpose: string) =>
  Buffer.from(hkdfSync('sha256', secret, 'wedding-household-codes', purpose, 32));

/** Dev-only keys for pr-N/local/test stacks, which hold fake data. Refused elsewhere by env.ts. */
export const DEV_PEPPER = 'insecure-dev-only-pepper-0000000000000000';
export const DEV_ENC_KEY = 'insecure-dev-only-enc-key-00000000000000000';

export function codeCrypto(pepper: string, encKey: string): CodeCrypto {
  const macKey = derive(pepper, 'digest');
  const aesKey = derive(encKey, 'encrypt');
  return {
    digest: (code) => createHmac('sha256', macKey).update(normalizeCode(code)).digest(),
    encrypt(code, householdId) {
      const iv = randomBytes(12);
      const c = createCipheriv('aes-256-gcm', aesKey, iv, { authTagLength: TAG_LEN });
      c.setAAD(Buffer.from(householdId));
      const ct = Buffer.concat([c.update(code, 'utf8'), c.final()]);
      return Buffer.concat([iv, c.getAuthTag(), ct]);
    },
    decrypt(blob, householdId) {
      const d = createDecipheriv('aes-256-gcm', aesKey, blob.subarray(0, 12), {
        authTagLength: TAG_LEN,
      });
      d.setAAD(Buffer.from(householdId));
      d.setAuthTag(blob.subarray(12, 12 + TAG_LEN));
      return Buffer.concat([d.update(blob.subarray(12 + TAG_LEN)), d.final()]).toString('utf8');
    },
  };
}
