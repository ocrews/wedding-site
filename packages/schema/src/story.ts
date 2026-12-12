import { z } from 'zod';

/**
 * "Our story" (ADR-0015): the short tale the old man reads by the fire before guests see the
 * site. Shared by the API (validation), admin (forms) and the player (drawing).
 */

/**
 * 8-bit scenes a page can show. `fireside` is the room itself (the old man in his chair); the
 * rest are drawn on the open book's page. Adding one: an entry here + its drawing in
 * apps/web/app/_guest/story/scenes.ts (the compiler insists).
 */
export const STORY_SCENES = {
  fireside: 'By the fire (the room)',
  cafe: 'The café',
  roadtrip: 'Road trip',
  home: 'Our first home',
  proposal: 'The proposal',
  stars: 'Under the stars',
  tent: 'The party tent',
} as const;
export type StoryScene = keyof typeof STORY_SCENES;
export const STORY_SCENE_IDS = Object.keys(STORY_SCENES) as StoryScene[];

export const STORY_SECONDS = { min: 3, max: 30 } as const;
/**
 * Videos are uploaded in pieces (Cloudflare caps one request at 100 MB). Every piece but the
 * last is exactly CHUNK_BYTES (R2 multipart needs equal-sized parts).
 */
export const CHUNK_BYTES = 48 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 500 * 1024 * 1024;

export const storyPageSchema = z.object({
  scene: z.enum(STORY_SCENE_IDS as [StoryScene, ...StoryScene[]]).nullable(),
  caption: z.string().trim().min(1).max(300),
  seconds: z.coerce.number().int().min(STORY_SECONDS.min).max(STORY_SECONDS.max),
});
export type StoryPageInput = z.infer<typeof storyPageSchema>;

/**
 * Story settings (site_settings key `story`): which mode plays, the closing card, and the full
 * video's details. Real names live only in the database.
 */
export const storySettingsSchema = z.object({
  /** `pages`: the 8-bit pages; `video`: your one full video, played on the book's pages. */
  mode: z.enum(['pages', 'video']).default('pages'),
  heading: z.string().trim().max(60).default('In loving memory of'),
  names: z.string().trim().max(120).default(''),
  line: z.string().trim().max(200).default(''),
  /** What the old man says before your video (video mode). */
  introLine: z
    .string()
    .trim()
    .max(300)
    .default('Come in, pull up a chair by the fire. Two people I know have something to tell you.'),
  /** What you say in the video: the text version and the on-screen captions. Lines may start
   * with a time (`0:12 …`) to place them exactly; otherwise they're spread evenly. */
  transcript: z.string().trim().max(6000).default(''),
  /** Set by the server when the full video is uploaded. */
  videoId: z.uuid().optional(),
  videoBytes: z.number().int().positive().optional(),
  /** Set by the server when the intro film (the theatre opening) is uploaded. */
  filmId: z.uuid().optional(),
  filmBytes: z.number().int().positive().optional(),
});
export type StorySettings = z.infer<typeof storySettingsSchema>;
/** What admin may edit (the video and film fields are the server's). */
export const storySettingsInput = storySettingsSchema.omit({
  videoId: true,
  videoBytes: true,
  filmId: true,
  filmBytes: true,
});
export type StoryClosing = Pick<StorySettings, 'heading' | 'names' | 'line'>;

/** A transcript turned into timed captions over `duration` seconds. */
export function transcriptCues(transcript: string, duration: number) {
  const lines = transcript
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  const timed = lines.map((l) => {
    // Match only the time prefix (no backtracking over the rest), then trim what follows.
    const m = /^(\d{1,2}):(\d{2})\s/.exec(l);
    return m
      ? { at: Number(m[1]) * 60 + Number(m[2]), text: l.slice(m[0].length).trim() }
      : { at: null, text: l };
  });
  const allTimed = timed.length > 0 && timed.every((t) => t.at !== null);
  const step = timed.length ? duration / timed.length : 0;
  return timed.map((t, i) => {
    const start = allTimed ? t.at! : i * step;
    const next = allTimed ? (timed[i + 1]?.at ?? duration) : (i + 1) * step;
    return { start, end: Math.max(start + 1, next), text: t.text };
  });
}

/** What the player gets. */
export interface StoryPage {
  id: string;
  scene: StoryScene | null;
  /** True when the page plays an uploaded clip (served by the API). */
  video: boolean;
  caption: string;
  seconds: number;
}
export interface Story {
  mode: 'pages' | 'video';
  pages: StoryPage[];
  closing: StoryClosing;
  introLine: string;
  transcript: string;
  /** Video mode with an uploaded video (served by the API). */
  fullVideo: boolean;
  /** An intro film is uploaded: it opens the story (after a tap, so it plays with sound). */
  film: boolean;
  /** Test households and Simple-mode households never have to watch. */
  exempt: boolean;
  simpleMode: boolean;
}
