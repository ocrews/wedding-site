import {
  GAMES,
  type QuestId,
  QUESTS,
  type SceneGameId,
  UNLOCKS,
  type UnlockId,
} from '@wedding/schema/game';

/**
 * Everything characters say in the game, in one place (G4). Edit text here; the logic lives in
 * game-view.tsx and dialog.ts. Records keyed by game/quest ids are checked by the compiler, so a new
 * game or quest can't ship without its lines.
 */

/** Quest lines per step: offer, still looking, found it (turning in), done. */
export const QUEST_LINES: Record<
  QuestId,
  [offer: string, looking: string, thanks: string, after: string]
> = {
  lantern: [
    'The path to the tent gets dark after sunset. Could you fetch my spare lantern? I left it by the little shed up north.',
    'Any luck? The lantern should be right by the little shed, north of the barn.',
    'My lantern! The path is all lit now. Here, keep one for yourself.',
    'Thanks again for lighting the path!',
  ],
  record: [
    'Disaster! My lucky record is missing. Last I saw it, it was in the back corner of the tent.',
    'Still no record… try the far back corner of the tent, behind the barrels.',
    'THAT’S my record! You’re a legend. Take these, you’ve earned them.',
    'Lucky record’s back in the crate. You rock!',
  ],
  apple: [
    'The horse has been so good all day. Could you find her an apple? There’s a tree out west in the meadow.',
    'The apple tree’s out west, past the tent. Look near the trees.',
    'Crunch! She loves it. You’ve earned this hat, partner.',
    'She’s still talking about that apple.',
  ],
};
export const QUEST_ACCEPT = 'I’ll find it!';
/** How quest givers are called in hints ("Take it to …"). */
export const GIVER_NAME: Record<QuestId, string> = {
  lantern: 'the Innkeeper',
  record: 'the DJ',
  apple: 'the Stablehand',
};

/** What each minigame station says before you play. */
export const PITCH: Record<SceneGameId, string> = {
  dance: 'The floor is yours! Hit the arrows on the beat.',
  fishing: 'Fish are biting today. Want to cast a line?',
  cornhole: 'Eight bags, one hole. Show me your aim!',
  fireflies: 'Night’s falling over the meadow. Catch as many fireflies as you can!',
  smores: 'Pull up a log! Toast me a golden marshmallow and I’ll build you a s’more.',
};

export const LINES = {
  play: 'Play',
  scoreboard: 'Scoreboard',
  best: (game: SceneGameId, best: number | undefined) =>
    best != null ? `Your best: ${best} ${GAMES[game].unit}.` : 'You haven’t played yet.',
  triviaIntro: 'Think you know the couple? Answer my questions!',
  triviaBest: (best: number | undefined) =>
    best != null
      ? `Your score: ${best}. You can play again for fun.`
      : 'Only your first try counts for the scoreboard.',
  triviaStart: 'Start quiz',
  djBridge: 'Now, about that guest list…',
  coopTitle: 'Chicken roundup',
  coopCount: (n: number, total: number) => `${n} of ${total} chickens are home.`,
  coopHow: [
    'They run from you, so come at them from the far side and drive them to the gate.',
    'Pin them against fences and barns. Mind the rooster: corner him and he pecks.',
  ],
  coopDone: (time: string) =>
    time ? `The whole flock is home! Your time: ${time}.` : 'The whole flock is home!',
  djRsvp: 'RSVP with the DJ',
};

export const TOASTS = {
  gnome: (n: number, total: number) => `🧙 Found a gnome! (${n}/${total})`,
  mushroom: '🍄 Whoa… the colors…',
  questItem: (q: QuestId) =>
    `Got the ${QUESTS[q].item.toLowerCase()}! Take it to ${GIVER_NAME[q]}.`,
  unlocked: (id: UnlockId) => `🎁 Unlocked: ${UNLOCKS[id].name}! Wear it from “Change look”.`,
  scoreFailed: 'That score didn’t save.',
  chicken: (n: number, total: number) => `🐔 Into the coop! (${n}/${total})`,
  flockHome: '🐔 The whole flock is home!',
  peck: '🐓 Bawk! The rooster pecks back.',
};

/** Fixed NPC lines (the rest comes from the site's content, see dialog.ts). */
export const NPC_LINES = {
  welcome: (greeting: string) => [
    [`Welcome to the party grounds, ${greeting}!`, 'Follow the lanterns west to the tent.'],
    ['Walk: arrow keys / WASD, or the pad.', 'Talk: Space / E, or the A button.'],
  ],
  scheduleIntro: 'Here’s how the day goes…',
  scheduleEmpty: 'The schedule is still being written. Check back soon!',
  travelEmpty: 'Travel tips are on their way!',
  stayIntro: 'Need a bed for the night? Here’s where folks are staying.',
  stayEmpty: 'Hotel list coming soon!',
  stayMore: 'Links and room block details are in the Stay section.',
  nearVenue: 'Near the venue',
  nearAirport: 'Near the airport',
  openStay: 'Open Stay',
  goRsvp: 'Go to RSVP',
  drive: (min: number) => `About ${min} minutes by car.`,
  faqIntro: 'Hoo! Wise owl here. Ask me anything…',
  faqEmpty: 'Hoo! Ask me again later.',
  coupleDefault: (greeting: string) => `So glad you're here, ${greeting}!`,
  guestDefault: (name: string) => `${name} is having a great time!`,
  rsvpFallback: [
    'Yo! The RSVP booth is still being wired up.',
    'For now, RSVP on the main page. Then come back and dance!',
  ] as const,
};
