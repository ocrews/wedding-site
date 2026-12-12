'use client';

import { setCoupleName } from './api';

/** Tells the photo captions the couple's names (from the site title). Renders nothing. */
export function CoupleName({ title }: { title: string }) {
  setCoupleName(title);
  return null;
}
