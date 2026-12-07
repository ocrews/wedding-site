-- Content items now use the typed shapes in src/content.ts (ADR-0008). Drop rows of retired
-- placeholder types that only ever existed in seeded staging/preview data; production had none.
DELETE FROM content_items
WHERE type NOT IN ('event', 'airport', 'getting-around', 'venue', 'hotel', 'faq', 'registry');
