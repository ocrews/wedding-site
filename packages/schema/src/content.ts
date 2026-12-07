import { z } from 'zod';

/**
 * Guest info sections (Spec 0001, ADR-0008). The repo holds only the shapes; real hotels,
 * schedule and answers are entered in /admin and live in Postgres. All content is shown only to
 * signed-in households.
 */

const text = (max: number) => z.string().trim().min(1).max(max);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));
const httpsUrl = z
  .url({ protocol: /^https$/ })
  .max(500)
  .describe('https link');

export const itemSchemas = {
  event: z.object({
    title: text(120),
    time: text(40),
    note: optionalText(500),
  }),
  airport: z.object({
    code: z
      .string()
      .trim()
      .regex(/^[A-Za-z]{3}$/, '3-letter airport code')
      .transform((s) => s.toUpperCase()),
    name: text(120),
    driveMinutes: z.coerce.number().int().min(0).max(600),
    recommended: z.boolean().default(false),
    notes: optionalText(500),
  }),
  'getting-around': z.object({
    title: text(120),
    body: text(1000),
  }),
  venue: z.object({
    name: text(120),
    address: optionalText(200),
    notes: optionalText(1000),
  }),
  hotel: z.object({
    name: text(120),
    area: z.enum(['venue', 'airport']),
    tier: z.enum(['budget', 'mid', 'upscale']),
    distance: optionalText(80),
    url: httpsUrl,
    phone: optionalText(30),
    notes: optionalText(500),
    blockCode: optionalText(60),
    blockRate: optionalText(60),
    bookBy: z.iso
      .date()
      .optional()
      .or(z.literal('').transform(() => undefined)),
  }),
  faq: z.object({
    question: text(200),
    answer: text(2000),
  }),
  registry: z.object({
    label: text(80),
    url: httpsUrl,
    note: optionalText(200),
  }),
} as const;

export type ItemType = keyof typeof itemSchemas;
export type ItemBody<T extends ItemType> = z.infer<(typeof itemSchemas)[T]>;
export const ITEM_TYPES = Object.keys(itemSchemas) as ItemType[];

/** Scroll order on the guest page. */
export const SECTIONS = [
  { key: 'schedule', label: 'Schedule', types: ['event'] },
  { key: 'travel', label: 'Travel', types: ['airport', 'getting-around', 'venue'] },
  { key: 'stay', label: 'Stay', types: ['hotel'] },
  { key: 'faq', label: 'FAQ', types: ['faq'] },
  { key: 'registry', label: 'Registry', types: ['registry'] },
] as const satisfies readonly { key: string; label: string; types: readonly ItemType[] }[];

export type SectionKey = (typeof SECTIONS)[number]['key'];
export const SECTION_KEYS = SECTIONS.map((s) => s.key) as SectionKey[];

export function sectionAllows(section: string, type: string): type is ItemType {
  const s = SECTIONS.find((x) => x.key === section);
  return !!s && (s.types as readonly string[]).includes(type);
}

/** Validate a body for a type; returns the cleaned body or the first problem. */
export function parseItem(
  type: string,
  body: unknown,
): { ok: true; body: Record<string, unknown> } | { ok: false; message: string } {
  if (!(type in itemSchemas)) return { ok: false, message: `unknown item type "${type}"` };
  const r = itemSchemas[type as ItemType].safeParse(body);
  if (r.success) return { ok: true, body: r.data as Record<string, unknown> };
  const i = r.error.issues[0]!;
  return { ok: false, message: `${i.path.join('.') || type}: ${i.message}` };
}

/** Form fields for the admin editor (one per schema key, same order). */
export interface Field {
  name: string;
  label: string;
  kind: 'text' | 'textarea' | 'number' | 'url' | 'checkbox' | 'select' | 'date';
  options?: readonly { value: string; label: string }[];
  required?: boolean;
  hint?: string;
}

export const ITEM_FIELDS: Record<ItemType, { label: string; fields: Field[] }> = {
  event: {
    label: 'Event',
    fields: [
      { name: 'title', label: 'Title', kind: 'text', required: true },
      { name: 'time', label: 'Time', kind: 'text', required: true, hint: 'e.g. 4:30 PM' },
      { name: 'note', label: 'Note', kind: 'textarea' },
    ],
  },
  airport: {
    label: 'Airport',
    fields: [
      { name: 'code', label: 'Code', kind: 'text', required: true, hint: '3 letters' },
      { name: 'name', label: 'Name', kind: 'text', required: true },
      {
        name: 'driveMinutes',
        label: 'Drive to the venue area (minutes)',
        kind: 'number',
        required: true,
      },
      { name: 'recommended', label: 'Recommended', kind: 'checkbox' },
      { name: 'notes', label: 'Notes', kind: 'textarea' },
    ],
  },
  'getting-around': {
    label: 'Getting around',
    fields: [
      { name: 'title', label: 'Title', kind: 'text', required: true },
      { name: 'body', label: 'Details', kind: 'textarea', required: true },
    ],
  },
  venue: {
    label: 'Venue',
    fields: [
      { name: 'name', label: 'Name', kind: 'text', required: true },
      { name: 'address', label: 'Address', kind: 'text', hint: 'Shows directions buttons' },
      { name: 'notes', label: 'Parking / arrival notes', kind: 'textarea' },
    ],
  },
  hotel: {
    label: 'Hotel',
    fields: [
      { name: 'name', label: 'Name', kind: 'text', required: true },
      {
        name: 'area',
        label: 'Area',
        kind: 'select',
        required: true,
        options: [
          { value: 'venue', label: 'Near the venue' },
          { value: 'airport', label: 'Near the airport' },
        ],
      },
      {
        name: 'tier',
        label: 'Price',
        kind: 'select',
        required: true,
        options: [
          { value: 'budget', label: '$' },
          { value: 'mid', label: '$$' },
          { value: 'upscale', label: '$$$' },
        ],
      },
      { name: 'distance', label: 'Distance', kind: 'text', hint: 'e.g. about 10 min to the venue' },
      { name: 'url', label: 'Website (https)', kind: 'url', required: true },
      { name: 'phone', label: 'Phone', kind: 'text' },
      { name: 'notes', label: 'Notes', kind: 'textarea' },
      { name: 'blockCode', label: 'Room block code', kind: 'text' },
      { name: 'blockRate', label: 'Room block rate', kind: 'text' },
      { name: 'bookBy', label: 'Book by', kind: 'date' },
    ],
  },
  faq: {
    label: 'Question',
    fields: [
      { name: 'question', label: 'Question', kind: 'text', required: true },
      { name: 'answer', label: 'Answer', kind: 'textarea', required: true },
    ],
  },
  registry: {
    label: 'Registry link',
    fields: [
      { name: 'label', label: 'Label', kind: 'text', required: true },
      { name: 'url', label: 'Link (https)', kind: 'url', required: true },
      { name: 'note', label: 'Note', kind: 'text' },
    ],
  },
};

/**
 * Bulk import format (admin "Import content"):
 * { "sections": { "stay": [ { "type": "hotel", "name": "…", … } ], … } }
 */
export const importSchema = z.object({
  sections: z.partialRecord(
    z.enum(SECTION_KEYS as [SectionKey, ...SectionKey[]]),
    z.array(z.record(z.string(), z.unknown())).max(100),
  ),
});
