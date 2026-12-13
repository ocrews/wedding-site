import { describe, expect, it } from 'vitest';
import {
  ITEM_FIELDS,
  ITEM_TYPES,
  itemSchemas,
  parseItem,
  MODULE_KEYS,
  MODULES,
  sectionAllows,
  SECTIONS,
  siteSettingsSchema,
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

  it('modules have unique keys; widgets hold no items; RSVP is required', () => {
    expect(new Set(MODULE_KEYS).size).toBe(MODULES.length);
    for (const m of MODULES) if (m.kind === 'widget') expect(m.types).toEqual([]);
    expect(SECTIONS.map((s) => s.key)).not.toContain('rsvp');
    expect(MODULES.find((m) => m.key === 'rsvp')).toMatchObject({ required: true, on: true });
  });

  it('new item types validate', () => {
    expect(parseItem('spot', { label: 'Tent', kind: 'tent', x: '40', y: 101 })).toMatchObject({
      ok: false,
    });
    expect(parseItem('spot', { label: 'Tent', kind: 'tent', x: '40', y: '20' })).toEqual({
      ok: true,
      body: { label: 'Tent', kind: 'tent', x: 40, y: 20 },
    });
    expect(
      parseItem('place', { name: 'Cafe (Fake)', category: 'coffee', url: 'http://x.test' }),
    ).toMatchObject({ ok: false });
    expect(parseItem('member', { name: 'Sam (Fake)', role: 'Best man' })).toMatchObject({
      ok: true,
    });
  });

  it('site settings default the theme and need an offset on the date', () => {
    expect(siteSettingsSchema.parse({})).toEqual({ theme: 'gazette' });
    expect(siteSettingsSchema.safeParse({ weddingAt: '2030-06-01T16:00:00' }).success).toBe(false);
    expect(
      siteSettingsSchema.parse({ theme: 'meadow', weddingAt: '2030-06-01T16:00:00-05:00' }),
    ).toMatchObject({ theme: 'gazette' }); // retired presets read as the Gazette
    expect(siteSettingsSchema.safeParse({ theme: 'disco' }).success).toBe(false);
  });
});

describe('story transcript cues', async () => {
  const { transcriptCues, storySettingsSchema } = await import('./story.js');
  it('spreads untimed lines evenly and honours times when every line has one', () => {
    expect(transcriptCues('Hi\nWe met\nCome party', 30)).toEqual([
      { start: 0, end: 10, text: 'Hi' },
      { start: 10, end: 20, text: 'We met' },
      { start: 20, end: 30, text: 'Come party' },
    ]);
    expect(transcriptCues('0:00 Hi\n0:12 We met', 40)).toEqual([
      { start: 0, end: 12, text: 'Hi' },
      { start: 12, end: 40, text: 'We met' },
    ]);
    expect(transcriptCues('', 30)).toEqual([]);
  });
  it('front-page lines are optional text; clippings are validated and capped', () => {
    const s = siteSettingsSchema.parse({
      headline: '  A Union Most Joyous ',
      deck: '',
      clippings: [{ head: 'Notice', body: 'Hens at large.' }],
    });
    expect(s.headline).toBe('A Union Most Joyous');
    expect(s.deck).toBeUndefined();
    expect(s.clippings).toEqual([{ head: 'Notice', body: 'Hens at large.', picture: 'none' }]);
    expect(siteSettingsSchema.parse({ clippings: [] }).clippings).toEqual([]);
    const nine = Array.from({ length: 9 }, () => ({ head: 'x', body: 'y' }));
    expect(siteSettingsSchema.safeParse({ clippings: nine }).success).toBe(false);
    expect(siteSettingsSchema.safeParse({ clippings: [{ head: '', body: 'y' }] }).success).toBe(
      false,
    );
  });
  it('story settings default to the 8-bit pages', () => {
    expect(storySettingsSchema.parse({})).toMatchObject({ mode: 'pages', names: '' });
  });
});
