import { describe, expect, it } from 'vitest';
import { parseGuestList } from './csv.js';

describe('guest list CSV', () => {
  it('parses quoted fields, ;-separated guests, CRLF and a BOM', () => {
    const csv =
      '\uFEFFhousehold,guests,extra_guests,notes\r\n"Sam & Alex (Fake), Jr",Sam (Fake); Alex (Fake),2,"says ""hi"""\r\nRiver (Fake),River (Fake),0,\r\n';
    const { rows, errors } = parseGuestList(csv);
    expect(errors).toEqual([]);
    expect(rows).toEqual([
      {
        line: 2,
        label: 'Sam & Alex (Fake), Jr',
        guests: ['Sam (Fake)', 'Alex (Fake)'],
        maxExtraGuests: 2,
        notes: 'says "hi"',
      },
      { line: 3, label: 'River (Fake)', guests: ['River (Fake)'], maxExtraGuests: 0, notes: null },
    ]);
  });

  it('reports bad rows by line without dropping good ones', () => {
    const csv =
      'household,guests,extra_guests\nA (Fake),A,11\n,B,0\nC (Fake),,0\nD (Fake),D,1\nd (fake),D2,0\n';
    const { rows, errors } = parseGuestList(csv);
    expect(rows.map((r) => r.label)).toEqual(['D (Fake)']);
    expect(errors.map((e) => e.line)).toEqual([2, 3, 4, 6]);
  });

  it('requires the header', () => {
    expect(parseGuestList('name,count\nx,1').errors[0]!.line).toBe(1);
  });
});
