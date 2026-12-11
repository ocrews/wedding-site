import { eq, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_LOOK } from '@wedding/schema/avatar';
import { gameScores, guests, households } from '@wedding/schema/db';
import { CHICKEN_IDS, CHICKEN_MAX_MS, MAP_GNOME_IDS } from '@wedding/schema/game';
import { SESSION_COOKIE } from '../admin/routes.js';
import { memoryStore } from '../admin/store.js';
import { buildApp } from '../app.js';
import { GUEST_COOKIE } from '../guest/routes.js';
import { codeCrypto, generateCode } from '../household-code/codes.js';
import { freshDb, TEST_DATABASE_URL } from '../test/db.js';

const ORIGIN = 'https://pr-1.example.test';
const codes = codeCrypto('p'.repeat(40), 'e'.repeat(40));
const w = { origin: ORIGIN };

describe.skipIf(!TEST_DATABASE_URL)(
  'game G4: scores, progress, unlocks, trivia (real Postgres)',
  () => {
    let pool: pg.Pool;
    let db: NodePgDatabase;
    let app: ReturnType<typeof buildApp>;
    let admin: Record<string, string>;

    beforeAll(async () => {
      ({ pool, db } = await freshDb());
      const store = memoryStore();
      app = buildApp(
        {
          version: 't',
          checks: {},
          admin: { auth: { mode: 'fake', publicOrigin: ORIGIN }, store },
          households: { db, codes, slipBaseUrl: 'https://example.test' },
          guest: {
            db,
            codes,
            store,
            publicOrigin: ORIGIN,
            sessionUntil: new Date(Date.now() + 86_400_000 * 30),
          },
        },
        { logger: false },
      );
      const res = await app.inject({
        method: 'POST',
        url: '/admin/auth/fake-login',
        headers: { ...w, 'content-type': 'application/x-www-form-urlencoded' },
        payload: '',
      });
      admin = { [SESSION_COOKIE]: res.cookies.find((c) => c.name === SESSION_COOKIE)!.value };
    });
    afterAll(async () => {
      await app?.close();
      await pool?.end();
    });
    beforeEach(async () => {
      await db.execute(
        sql`truncate households, avatars, game_settings, tickets, audit_log, game_scores, game_progress, trivia_questions cascade`,
      );
    });

    async function household(names: string[]) {
      const [h] = await db
        .insert(households)
        .values({ label: `H ${names[0]} (Fake)`, greeting: 'Hi (Fake)' })
        .returning();
      const code = generateCode();
      await db
        .update(households)
        .set({ codeDigest: codes.digest(code), codeCiphertext: codes.encrypt(code, h!.id) })
        .where(eq(households.id, h!.id));
      const gs = await db
        .insert(guests)
        .values(names.map((firstName, i) => ({ householdId: h!.id, firstName, sortOrder: i })))
        .returning({ id: guests.id });
      // A fresh address per sign-in, so the login rate limit never kicks in here.
      const res = await app.inject({
        method: 'POST',
        url: '/guest/login',
        headers: { ...w, 'cf-connecting-ip': `198.51.100.${++logins}` },
        payload: { code },
      });
      return {
        cookies: { [GUEST_COOKIE]: res.cookies.find((c) => c.name === GUEST_COOKIE)!.value },
        guestIds: gs.map((g) => g.id),
      };
    }

    const game = (cookies: Record<string, string>) =>
      app.inject({ method: 'GET', url: '/guest/game', cookies });

    let logins = 0;
    const post = (url: string, cookies: Record<string, string>, payload: object) =>
      app.inject({ method: 'POST', url, headers: w, cookies, payload });
    /** Pretend the last play was a minute ago, so the next score isn't "too fast". */
    const rewind = () => db.update(gameScores).set({ updatedAt: sql`now() - interval '1 minute'` });

    it('scores: best per guest, unlock on first play, plausibility + pacing, household-scoped', async () => {
      const a = await household(['Sam (Fake)']);
      const b = await household(['Other (Fake)']);
      const gid = a.guestIds[0]!;

      let r = await post(`/guest/play/${gid}/score`, a.cookies, { game: 'dance', score: 1200 });
      expect(r.statusCode).toBe(200);
      expect(r.json()).toMatchObject({ best: 1200, newBest: true, unlocked: 'partyhat' });
      expect(r.json().progress.unlocked).toEqual(['partyhat']);

      r = await post(`/guest/play/${gid}/score`, a.cookies, { game: 'dance', score: 900 });
      expect(r.statusCode).toBe(429);
      await rewind();
      r = await post(`/guest/play/${gid}/score`, a.cookies, { game: 'dance', score: 900 });
      expect(r.json()).toMatchObject({ best: 1200, newBest: false, unlocked: null });

      expect(
        (await post(`/guest/play/${gid}/score`, a.cookies, { game: 'dance', score: 999999 }))
          .statusCode,
      ).toBe(400);
      expect(
        (await post(`/guest/play/${gid}/score`, a.cookies, { game: 'trivia', score: 5 }))
          .statusCode,
      ).toBe(400);
      expect(
        (await post(`/guest/play/${gid}/score`, b.cookies, { game: 'fishing', score: 5 }))
          .statusCode,
      ).toBe(404);
      expect(
        (
          await app.inject({
            method: 'POST',
            url: `/guest/play/${gid}/score`,
            headers: w,
            payload: { game: 'dance', score: 1 },
          })
        ).statusCode,
      ).toBe(401);

      const g = (await game(a.cookies)).json();
      expect(g.guests[0].progress).toMatchObject({ unlocked: ['partyhat'], best: { dance: 1200 } });
    });

    it('leaderboard: top first names per game, test household hidden, signed-in only', async () => {
      const a = await household(['Sam (Fake)']);
      const b = await household(['Kit (Fake)']);
      await post(`/guest/play/${a.guestIds[0]}/score`, a.cookies, { game: 'fishing', score: 30 });
      await post(`/guest/play/${b.guestIds[0]}/score`, b.cookies, { game: 'fishing', score: 80 });
      await db
        .update(households)
        .set({ isTest: true })
        .where(eq(households.label, 'H Kit (Fake) (Fake)'));

      expect((await app.inject({ method: 'GET', url: '/guest/play/leaderboard' })).statusCode).toBe(
        401,
      );
      const res = await app.inject({
        method: 'GET',
        url: '/guest/play/leaderboard',
        cookies: a.cookies,
      });
      expect(res.headers['cache-control']).toContain('no-store');
      const boards = res.json().boards;
      expect(boards.fishing).toEqual([{ firstName: 'Sam (Fake)', best: 30, look: null }]);
      expect(Object.keys(boards).sort()).toEqual([
        'chickens',
        'cornhole',
        'dance',
        'fireflies',
        'fishing',
        'smores',
        'trivia',
      ]);
      expect(JSON.stringify(boards)).not.toMatch(/guestId|household|H Sam/);
    });

    it('progress: gnomes, quests in order, mushroom; earned accessories become wearable', async () => {
      const a = await household(['Sam (Fake)']);
      const gid = a.guestIds[0]!;
      const prog = (p: object) => post(`/guest/play/${gid}/progress`, a.cookies, p);
      const wear = (items: object) =>
        app.inject({
          method: 'PUT',
          url: `/guest/avatars/${gid}`,
          headers: w,
          cookies: a.cookies,
          payload: { look: { ...DEFAULT_LOOK, ...items } },
        });

      expect((await wear({ hat: 'gnomehat' })).statusCode).toBe(403);
      // Base items in every slot at once are fine; an earned one anywhere is checked.
      expect(
        (await wear({ hat: 'beanie', face: 'facepaint', neck: 'bowtie', held: 'mug' })).statusCode,
      ).toBe(200);
      expect((await wear({ hat: 'beanie', held: 'lantern' })).statusCode).toBe(403);
      // An item in the wrong slot is invalid.
      expect((await wear({ held: 'cowboyhat' })).statusCode).toBe(400);

      for (const id of MAP_GNOME_IDS)
        expect((await prog({ event: 'gnome', id })).json().unlocked).toBeNull();
      expect(
        (await prog({ event: 'gnome', id: MAP_GNOME_IDS[0] })).json().progress.gnomes,
      ).toHaveLength(MAP_GNOME_IDS.length);
      expect((await prog({ event: 'gnome', id: 'gnome-99' })).statusCode).toBe(400);
      // The game can't claim the website's gnome; only the site endpoint can.
      expect((await prog({ event: 'gnome', id: 'gnome-site' })).statusCode).toBe(400);
      const site = await post('/guest/play/site-gnome', a.cookies, {});
      expect(site.json()).toMatchObject({ found: true, unlocked: ['Sam (Fake)'] });
      expect((await post('/guest/play/site-gnome', a.cookies, {})).json()).toMatchObject({
        found: false,
        unlocked: [],
      });
      expect((await wear({ hat: 'gnomehat' })).statusCode).toBe(200);

      expect((await prog({ event: 'quest', quest: 'lantern', step: 2 })).statusCode).toBe(409);
      expect((await prog({ event: 'quest', quest: 'lantern', step: 1 })).statusCode).toBe(200);
      expect(
        (await prog({ event: 'quest', quest: 'lantern', step: 1 })).json().unlocked,
      ).toBeNull();
      await prog({ event: 'quest', quest: 'lantern', step: 2 });
      const done = (await prog({ event: 'quest', quest: 'lantern', step: 3 })).json();
      expect(done).toMatchObject({ unlocked: 'lantern', progress: { quests: { lantern: 3 } } });

      expect((await prog({ event: 'mushroom' })).json().unlocked).toBe('mushroomcap');
      expect((await prog({ event: 'mushroom' })).json().unlocked).toBeNull();
    });

    it('trivia: admin writes questions; guests never see answers; graded server-side, first try counts', async () => {
      const a = await household(['Sam (Fake)']);
      const gid = a.guestIds[0]!;
      const adm = (method: 'POST' | 'PUT' | 'DELETE', url: string, payload: object = {}) =>
        app.inject({ method, url, headers: w, cookies: admin, payload });

      expect(
        (
          await adm('POST', '/admin/game/trivia', {
            prompt: 'Bad one?',
            choices: ['A', 'B'],
            answer: 3,
          })
        ).statusCode,
      ).toBe(400);
      await adm('POST', '/admin/game/trivia', {
        prompt: 'First date spot?',
        choices: ['Diner', 'Lake', 'Zoo'],
        answer: 1,
      });
      const qs = (
        await adm('POST', '/admin/game/trivia', {
          prompt: 'Who said hi first?',
          choices: ['One', 'Two'],
          answer: 0,
        })
      ).json().questions;
      expect(qs).toHaveLength(2);
      expect(
        (await app.inject({ method: 'GET', url: '/admin/game/trivia', cookies: a.cookies }))
          .statusCode,
      ).toBe(401);

      const g = (
        await app.inject({ method: 'GET', url: '/guest/play/trivia', cookies: a.cookies })
      ).json();
      expect(g.questions).toHaveLength(2);
      expect(JSON.stringify(g)).not.toContain('answer');

      const [q1, q2] = qs;
      let r = await post(`/guest/play/${gid}/trivia`, a.cookies, {
        answers: [
          { id: q1.id, choice: 1 },
          { id: q2.id, choice: 1 },
        ],
      });
      expect(r.json()).toMatchObject({ correct: 1, total: 2, best: 1, unlocked: 'crown' });
      expect(r.json().answers).toEqual({ [q1.id]: 1, [q2.id]: 0 });

      await rewind();
      r = await post(`/guest/play/${gid}/trivia`, a.cookies, {
        answers: [
          { id: q1.id, choice: 1 },
          { id: q2.id, choice: 0 },
        ],
      });
      expect(r.json()).toMatchObject({ correct: 2, best: 1 });

      const reset = await adm('POST', '/admin/game/scores/reset', { game: 'trivia' });
      expect(reset.json().boards.trivia).toEqual([]);
      expect((await adm('DELETE', `/admin/game/trivia/${q1.id}`)).json().questions).toHaveLength(1);
    });

    it('site gnome: counts for everyone in the household, signed-in only', async () => {
      const a = await household(['Sam (Fake)', 'Kit (Fake)']);
      expect(
        (
          await app.inject({
            method: 'POST',
            url: '/guest/play/site-gnome',
            headers: w,
            payload: {},
          })
        ).statusCode,
      ).toBe(401);
      expect((await post('/guest/play/site-gnome', a.cookies, {})).json()).toMatchObject({
        found: true,
        unlocked: [],
      });
      const g = (await game(a.cookies)).json();
      for (const guest of g.guests) expect(guest.progress.gnomes).toEqual(['gnome-site']);
    });

    it('chickens: herded ones stay home; the full flock puts its time on the board (lowest first)', async () => {
      const a = await household(['Sam (Fake)']);
      const b = await household(['Kim (Fake)']);
      const herd = (h: typeof a, id: string, ms: number) =>
        post(`/guest/play/${h.guestIds[0]}/progress`, h.cookies, { event: 'chicken', id, ms });

      expect((await herd(a, 'hen-99', 1000)).statusCode).toBe(400);
      let r = await herd(a, CHICKEN_IDS[0]!, 30_000);
      expect(r.json()).toMatchObject({ unlocked: null, progress: { chickens: [CHICKEN_IDS[0]] } });
      // Again: idempotent, no extra time.
      await herd(a, CHICKEN_IDS[0]!, 30_000);
      // Time per chicken is capped (a tab left open doesn't count against you).
      for (const id of CHICKEN_IDS.slice(1, -1)) await herd(a, id, 24 * 3_600_000);
      r = await herd(a, CHICKEN_IDS.at(-1)!, 10_000);
      const expected = Math.round((30_000 + 10 * CHICKEN_MAX_MS + 10_000) / 1000);
      expect(r.json()).toMatchObject({ unlocked: 'chickenhat' });
      expect(r.json().progress.best.chickens).toBe(expected);
      expect(r.json().progress.chickens).toHaveLength(CHICKEN_IDS.length);

      for (const id of CHICKEN_IDS) await herd(b, id, 5_000);
      const boards = (
        await app.inject({ method: 'GET', url: '/guest/play/leaderboard', cookies: a.cookies })
      ).json().boards;
      expect(boards.chickens.map((x: { firstName: string }) => x.firstName)).toEqual([
        'Kim (Fake)',
        'Sam (Fake)',
      ]);
    });

    it('ghosts: placeholders until admin sets them; guests get names, looks, sayings', async () => {
      const a = await household(['Sam (Fake)']);
      expect((await game(a.cookies)).json().ghosts).toHaveLength(2);
      const ghosts = [
        {
          name: 'Spirit A (Fake)',
          look: { ...DEFAULT_LOOK, facialHair: 'beard' },
          sayings: ['One (Fake)', 'Two (Fake)'],
        },
        { name: 'Spirit B (Fake)', look: DEFAULT_LOOK, sayings: ['Three (Fake)'] },
      ];
      const put = (payload: object, cookies = admin) =>
        app.inject({ method: 'PUT', url: '/admin/game/ghosts', headers: w, cookies, payload });
      expect((await put({ ghosts: [ghosts[0]] })).statusCode).toBe(400);
      expect(
        (await put({ ghosts: [{ ...ghosts[0], sayings: Array(6).fill('x') }, ghosts[1]] }))
          .statusCode,
      ).toBe(400);
      expect((await put({ ghosts }, a.cookies)).statusCode).toBe(401);
      expect((await put({ ghosts })).statusCode).toBe(200);
      expect((await game(a.cookies)).json().ghosts).toEqual(ghosts);
    });

    it('pets: placeholders until admin names them; their quests unlock a wearable', async () => {
      const a = await household(['Sam (Fake)']);
      expect((await game(a.cookies)).json().pets.dog.name).toBeTruthy();
      const pets = {
        dog: { name: 'Rex (Fake)', sayings: ['Woof (Fake)'] },
        cat: { name: 'Tom (Fake)', sayings: ['Meow (Fake)', 'Mrrp (Fake)'] },
      };
      const put = (payload: object) =>
        app.inject({
          method: 'PUT',
          url: '/admin/game/pets',
          headers: w,
          cookies: admin,
          payload,
        });
      expect((await put({ pets: { dog: pets.dog } })).statusCode).toBe(400);
      expect((await put({ pets })).statusCode).toBe(200);
      expect((await game(a.cookies)).json().pets).toEqual(pets);
      const step = (quest: string, s: number) =>
        post(`/guest/play/${a.guestIds[0]}/progress`, a.cookies, {
          event: 'quest',
          quest,
          step: s,
        });
      await step('cheese', 1);
      await step('cheese', 2);
      expect((await step('cheese', 3)).json()).toMatchObject({ unlocked: 'catears' });
    });
  },
);
