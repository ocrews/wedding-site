import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { ContentSection, Household } from '../_guest/types';
import { PlayClient } from './play-client';

// The game is for signed-in households only: no session → back to the code box.
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Play' };

async function guestApi<T>(path: string, session: string): Promise<T | null> {
  try {
    const res = await fetch(`${process.env.API_URL ?? 'http://127.0.0.1:4000'}${path}`, {
      headers: { cookie: `__Host-hh=${session}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(3000),
    });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

export default async function Play() {
  const session = (await cookies()).get('__Host-hh')?.value;
  if (!session) redirect('/');
  const [h, content] = await Promise.all([
    guestApi<Household>('/guest/me', session),
    guestApi<{ sections: ContentSection[] }>('/guest/content', session),
  ]);
  if (!h) redirect('/');
  return <PlayClient greeting={h.greeting} sections={content?.sections ?? []} />;
}
