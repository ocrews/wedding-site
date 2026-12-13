export interface InvitedGuest {
  id: string;
  firstName: string;
  email: string | null;
  dietary: string | null;
  attending: boolean | null;
}
export interface ExtraGuest {
  id?: string;
  firstName: string;
  ageGroup: 'adult' | 'child';
  dietary: string | null;
}
export interface Song {
  kind: 'dj' | 'karaoke';
  title: string;
  artist: string;
  singer: 'me' | 'us' | 'couple' | null;
}
export interface Household {
  greeting: string;
  maxExtraGuests: number;
  version: number;
  responded: boolean;
  respondedAt: string | null;
  invited: InvitedGuest[];
  extras: ExtraGuest[];
  songs: Song[];
}

export interface ContentItem {
  id: string;
  type: string;
  body: Record<string, unknown>;
}
export interface ContentSection {
  key: string;
  label: string;
  kind: 'items' | 'widget';
  items: ContentItem[];
}

export interface SiteSettings {
  theme: 'gazette';
  weddingAt?: string;
  tagline?: string;
  subline?: string;
  headline?: string;
  deck?: string;
  aside?: string;
  clippings?: { head: string; body: string; picture: 'none' | 'chicken' }[];
}
