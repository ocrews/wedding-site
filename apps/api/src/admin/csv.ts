/**
 * Guest-list import. One row per household (envelope):
 *
 *   household,guests,extra_guests,notes
 *   "Sam & Alex",Sam; Alex,2,
 *
 * `guests` is a ;-separated list of named invitees; `extra_guests` is how many more people they
 * may add at RSVP. Minimal RFC 4180 parsing (quotes, escaped quotes, CRLF); no dependency.
 */
export interface ImportRow {
  line: number;
  label: string;
  guests: string[];
  maxExtraGuests: number;
  notes: string | null;
}
export interface ImportError {
  line: number;
  message: string;
}

export const MAX_EXTRA_GUESTS = 10;
const MAX_ROWS = 500;
const MAX_FIELD = 200;

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"' && field === '') quoted = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

const clean = (s: string | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

export function parseGuestList(text: string): { rows: ImportRow[]; errors: ImportError[] } {
  const all = parseCsv(text.replace(/^\uFEFF/, ''));
  const rows: ImportRow[] = [];
  const errors: ImportError[] = [];
  const header = (all[0] ?? []).map((h) => clean(h).toLowerCase());
  const col = (name: string) => header.indexOf(name);
  const [iLabel, iGuests, iExtra, iNotes] = ['household', 'guests', 'extra_guests', 'notes'].map(
    col,
  );
  if (iLabel === -1 || iGuests === -1 || iExtra === -1) {
    return {
      rows,
      errors: [{ line: 1, message: 'header must include household, guests, extra_guests' }],
    };
  }
  const seen = new Set<string>();
  all.slice(1).forEach((cells, idx) => {
    const line = idx + 2;
    if (cells.every((c) => clean(c) === '')) return;
    if (rows.length >= MAX_ROWS) {
      if (rows.length === MAX_ROWS) errors.push({ line, message: `more than ${MAX_ROWS} rows` });
      return;
    }
    const label = clean(cells[iLabel!]);
    const guests = clean(cells[iGuests!]).split(';').map(clean).filter(Boolean);
    const extraRaw = clean(cells[iExtra!]) || '0';
    const notes = iNotes === -1 ? '' : clean(cells[iNotes!]);
    const extra = Number(extraRaw);
    const problems: string[] = [];
    if (!label) problems.push('household is empty');
    if (
      label.length > MAX_FIELD ||
      guests.some((g) => g.length > MAX_FIELD) ||
      notes.length > 1000
    ) {
      problems.push('a value is too long');
    }
    if (!Number.isInteger(extra) || extra < 0 || extra > MAX_EXTRA_GUESTS) {
      problems.push(`extra_guests must be 0–${MAX_EXTRA_GUESTS}`);
    }
    if (guests.length === 0 && extra === 0) problems.push('no guests and no extra guests');
    const key = label.toLowerCase();
    if (label && seen.has(key)) problems.push('duplicate household in this file');
    seen.add(key);
    if (problems.length) errors.push({ line, message: problems.join('; ') });
    else rows.push({ line, label, guests, maxExtraGuests: extra, notes: notes || null });
  });
  return { rows, errors };
}
