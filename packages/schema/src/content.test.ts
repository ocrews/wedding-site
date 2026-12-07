import { describe, expect, it } from 'vitest';
import {
  ITEM_FIELDS,
  ITEM_TYPES,
  itemSchemas,
  parseItem,
  sectionAllows,
  SECTIONS,
} from './content.js';

describe('content schemas', () => {
  it('every item type has form fields matching its schema keys', () => {
    for (const t of ITEM_TYPES) {
      expect(ITEM_FIELDS[t].fields.map((f) => f.name).sort()).toEqual(
        Object.keys(itemSchemas[t].shape).sort(),
      );
    }
  });

  it('every section lists only known types', () => {
    for (const s of SECTIONS) for (const t of s.types) expect(ITEM_TYPES).toContain(t);
    expect(sectionAllows('stay', 'hotel')).toBe(true);
    expect(sectionAllows('stay', 'faq')).toBe(false);
  });

  it('cleans and validates bodies', () => {
    expect(
      parseItem('airport', { code: 'abc', name: 'Sample (Fake)', driveMinutes: '45' }),
    ).toEqual({
      ok: true,
      body: { code: 'ABC', name: 'Sample (Fake)', driveMinutes: 45, recommended: false },
    });
    expect(
      parseItem('hotel', { name: 'X', area: 'venue', tier: 'mid', url: 'http://example.test' }),
    ).toMatchObject({
      ok: false,
    });
    expect(
      parseItem('hotel', {
        name: 'X',
        area: 'venue',
        tier: 'mid',
        url: 'https://example.test',
        bookBy: '',
      }),
    ).toMatchObject({
      ok: true,
    });
    expect(parseItem('nope', {})).toMatchObject({ ok: false });
  });
});
