import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { AvatarLook, Ghost } from '@wedding/schema/avatar';
import type { GameProgress, Pets } from '@wedding/schema/game';
import type { ContentSection, Household } from '../_guest/types';
import { type Couple, type Other, PlayClient, type Player } from './play-client';

// The game is for signed-in households (and the couple via admin). No session → the code box.
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Play' };

const API = process.env.API_URL ?? 'http://127.0.0.1:4000';

async function api<T>(path: string, cookie: string): Promise<T | null> {
  try {
    const res = await fetch(`${API}${path}`, {
      headers: { cookie },
      cache: 'no-store',
      signal: AbortSignal.timeout(3000),
    });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

interface GameData {
  couple: Couple[];
  weddingMode: boolean;
  funHint?: string;
  ghosts?: Ghost[];
  pets?: Pets;
}

export default async function Play({ searchParams }: { searchParams: Promise<{ as?: string }> }) {
  const jar = await cookies();
  const guest = jar.get('__Host-hh')?.value;
  const admin = jar.get('__Host-admin')?.value;
  const as = Number((await searchParams).as);

  // The couple, playing from their admin session (e.g. /play?as=1).
  if (admin && ([1, 2].includes(as) || !guest)) {
    const cookie = `__Host-admin=${admin}`;
    const [me, content, game] = await Promise.all([
      api<{ login: string }>('/admin/me', cookie),
      api<{ sections: (ContentSection & { status: string })[] }>('/admin/content', cookie),
      api<GameData>('/admin/game', cookie),
    ]);
    if (me && game) {
      const sections = (content?.sections ?? [])
        .filter((s) => s.status === 'published' && s.items.length > 0)
        .map(({ key, label, kind, items }) => ({ key, label, kind, items }));
      const players: Player[] = game.couple
        .filter((c) => !as || c.slot === as)
        .map((c) => ({
          id: `couple-${c.slot}`,
          name: c.name,
          look: c.look,
          coupleSlot: c.slot,
          weddingOutfit: c.weddingOutfit,
        }));
      return (
        <PlayClient
          mode="couple"
          greeting={players.map((p) => p.name).join(' & ') || 'you two'}
          sections={sections}
          players={players}
          couple={game.couple}
          others={[]}
          weddingMode={game.weddingMode}
          ghosts={game.ghosts}
          pets={game.pets}
          household={null}
        />
      );
    }
  }

  if (!guest) redirect('/');
  const cookie = `__Host-hh=${guest}`;
  const [h, content, game] = await Promise.all([
    api<Household>('/guest/me', cookie),
    api<{ sections: ContentSection[] }>('/guest/content', cookie),
    api<
      GameData & {
        guests: {
          guestId: string;
          firstName: string;
          look: AvatarLook | null;
          message: string | null;
          messageStatus: Player['messageStatus'];
          progress: GameProgress;
        }[];
        others: Other[];
      }
    >('/guest/game', cookie),
  ]);
  if (!h || !game) redirect('/');
  return (
    <PlayClient
      mode="guest"
      greeting={h.greeting}
      sections={content?.sections ?? []}
      players={game.guests.map((g) => ({
        id: g.guestId,
        name: g.firstName,
        look: g.look,
        message: g.message,
        messageStatus: g.messageStatus,
        progress: g.progress,
      }))}
      couple={game.couple}
      others={game.others}
      weddingMode={game.weddingMode}
      funHint={game.funHint}
      ghosts={game.ghosts}
      pets={game.pets}
      household={h}
    />
  );
}
