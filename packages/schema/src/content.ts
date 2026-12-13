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

/** Pins on the illustrated map (positions are % of the drawing, never real coordinates). */
export const SPOT_KINDS = [
  'tent',
  'ceremony',
  'parking',
  'food',
  'bar',
  'restroom',
  'games',
  'other',
] as const;
export const PLACE_CATEGORIES = [
  'eat',
  'drink',
  'coffee',
  'outdoors',
  'see',
  'shop',
  'other',
] as const;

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
  story: z.object({
    heading: optionalText(120),
    body: text(4000),
  }),
  milestone: z.object({
    when: text(40),
    title: text(120),
    note: optionalText(300),
  }),
  member: z.object({
    name: text(80),
    role: text(80),
    blurb: optionalText(300),
  }),
  spot: z.object({
    label: text(60),
    kind: z.enum(SPOT_KINDS),
    x: z.coerce.number().int().min(0).max(100),
    y: z.coerce.number().int().min(0).max(100),
    note: optionalText(300),
  }),
  place: z.object({
    name: text(120),
    category: z.enum(PLACE_CATEGORIES),
    url: httpsUrl,
    distance: optionalText(60),
    note: optionalText(300),
  }),
} as const;

export type ItemType = keyof typeof itemSchemas;
export type ItemBody<T extends ItemType> = z.infer<(typeof itemSchemas)[T]>;
export const ITEM_TYPES = Object.keys(itemSchemas) as ItemType[];

/**
 * Page modules, in their default scroll order. Admin can show/hide, reorder and relabel each one
 * (content_sections); `items` modules show only once they have items, `widget` modules render
 * live data (RSVP, song requests, guest wall, game card). Adding a module = one entry here + its
 * renderer in apps/web/app/_guest/modules.tsx (+ item types above if it has items).
 */
export const MODULES = [
  { key: 'story', label: 'Our story', kind: 'items', types: ['story', 'milestone'], on: true },
  { key: 'schedule', label: 'The day', kind: 'items', types: ['event'], on: true },
  { key: 'rsvp', label: 'RSVP', kind: 'widget', types: [], on: true, required: true },
  { key: 'photos', label: 'Photo wall', kind: 'widget', types: [], on: false },
  {
    key: 'travel',
    label: 'Travel',
    kind: 'items',
    types: ['airport', 'getting-around', 'venue'],
    on: true,
  },
  { key: 'stay', label: 'Stay', kind: 'items', types: ['hotel'], on: true },
  { key: 'party', label: 'Wedding party', kind: 'items', types: ['member'], on: true },
  { key: 'map', label: 'Map', kind: 'items', types: ['spot'], on: true },
  { key: 'nearby', label: 'Nearby', kind: 'items', types: ['place'], on: true },
  { key: 'songs', label: 'Songs', kind: 'widget', types: [], on: false },
  { key: 'wall', label: 'Guest wall', kind: 'widget', types: [], on: false },
  { key: 'game', label: 'Play', kind: 'widget', types: [], on: true },
  { key: 'faq', label: 'FAQ', kind: 'items', types: ['faq'], on: true },
  { key: 'registry', label: 'Registry', kind: 'items', types: ['registry'], on: true },
] as const satisfies readonly {
  key: string;
  label: string;
  kind: 'items' | 'widget';
  types: readonly ItemType[];
  /** Shown before an admin has touched it. */
  on: boolean;
  /** Can't be hidden (RSVP). */
  required?: true;
}[];

export type ModuleKey = (typeof MODULES)[number]['key'];
export const MODULE_KEYS = MODULES.map((m) => m.key) as ModuleKey[];
export const moduleOf = (key: string) => MODULES.find((m) => m.key === key);

/** Modules that hold items (the admin content editor and JSON import work on these). */
type ItemsModule = Extract<(typeof MODULES)[number], { kind: 'items' }>;
export const SECTIONS = MODULES.filter((m): m is ItemsModule => m.kind === 'items');
export type SectionKey = (typeof SECTIONS)[number]['key'];
export const SECTION_KEYS = SECTIONS.map((s) => s.key) as SectionKey[];

export function sectionAllows(section: string, type: string): type is ItemType {
  const s = SECTIONS.find((x) => x.key === section);
  return !!s && (s.types as readonly string[]).includes(type);
}

/**
 * The guest site's look: a token set in packages/ui/src/tokens.css (`[data-theme=…]`). Since the
 * Gazette redesign there is one; the older presets saved in the database read as it.
 */
export const THEMES = [{ key: 'gazette', label: 'The Wedding Gazette (dark newsprint)' }] as const;
export type ThemeKey = (typeof THEMES)[number]['key'];
const LEGACY_THEMES = ['lantern', 'meadow', 'rave'];

/** Site settings (admin → Site). Real values live in the database, never the repo. */
/** One pasted-on clipping on the back page (ADR-0017): a heading, the text, an optional drawing. */
export const clippingSchema = z.object({
  head: text(40),
  body: text(400),
  picture: z.enum(['none', 'chicken']).default('none'),
});
export type Clipping = z.infer<typeof clippingSchema>;

export const siteSettingsSchema = z.object({
  theme: z
    .preprocess(
      (v) => (typeof v === 'string' && LEGACY_THEMES.includes(v) ? 'gazette' : v),
      z.enum(THEMES.map((t) => t.key) as [ThemeKey, ...ThemeKey[]]),
    )
    .default('gazette'),
  /** Ceremony start with UTC offset, for the countdown (e.g. 2030-06-01T16:00:00-05:00). */
  weddingAt: z.iso
    .datetime({ offset: true })
    .optional()
    .or(z.literal('').transform(() => undefined)),
  /** Small kicker above the headline ("Extra! Extra!"). */
  tagline: optionalText(120),
  /** The date line under the headline; defaults to "<ceremony date> · Celebration to follow". */
  subline: optionalText(120),
  /** The front-page headline; defaults to "A Union Most Joyous". */
  headline: optionalText(120),
  /** The deck under the headline; defaults to "<site title> to wed beneath the open sky". */
  deck: optionalText(160),
  /** The italic line at the bottom of the headline stack. */
  aside: optionalText(160),
  /** The back page's pasted-on clippings. Unset: the built-in three; empty: none. */
  clippings: z.array(clippingSchema).max(8).optional(),
});
export type SiteSettings = z.infer<typeof siteSettingsSchema>;
export const DEFAULT_SITE: SiteSettings = siteSettingsSchema.parse({});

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
  story: {
    label: 'Story paragraph',
    fields: [
      { name: 'heading', label: 'Heading', kind: 'text', hint: 'e.g. How it started' },
      { name: 'body', label: 'Text', kind: 'textarea', required: true },
    ],
  },
  milestone: {
    label: 'Milestone',
    fields: [
      { name: 'when', label: 'When', kind: 'text', required: true, hint: 'e.g. a year' },
      { name: 'title', label: 'What happened', kind: 'text', required: true },
      { name: 'note', label: 'Note', kind: 'textarea' },
    ],
  },
  member: {
    label: 'Person',
    fields: [
      { name: 'name', label: 'Name', kind: 'text', required: true, hint: 'First name is enough' },
      { name: 'role', label: 'Role', kind: 'text', required: true, hint: 'e.g. Best man' },
      { name: 'blurb', label: 'A line about them', kind: 'textarea' },
    ],
  },
  spot: {
    label: 'Map pin',
    fields: [
      { name: 'label', label: 'Label', kind: 'text', required: true },
      {
        name: 'kind',
        label: 'Kind',
        kind: 'select',
        required: true,
        options: SPOT_KINDS.map((k) => ({ value: k, label: k[0]!.toUpperCase() + k.slice(1) })),
      },
      { name: 'x', label: 'Across (0–100)', kind: 'number', required: true, hint: '0 = left' },
      { name: 'y', label: 'Down (0–100)', kind: 'number', required: true, hint: '0 = top' },
      { name: 'note', label: 'Note', kind: 'textarea' },
    ],
  },
  place: {
    label: 'Place',
    fields: [
      { name: 'name', label: 'Name', kind: 'text', required: true },
      {
        name: 'category',
        label: 'Category',
        kind: 'select',
        required: true,
        options: PLACE_CATEGORIES.map((k) => ({
          value: k,
          label: k[0]!.toUpperCase() + k.slice(1),
        })),
      },
      { name: 'url', label: 'Link (https)', kind: 'url', required: true },
      { name: 'distance', label: 'Distance', kind: 'text', hint: 'e.g. 10 min drive' },
      { name: 'note', label: 'Note', kind: 'textarea' },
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
