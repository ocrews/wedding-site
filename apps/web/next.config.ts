import path from 'node:path';
import type { NextConfig } from 'next';

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
];

const config: NextConfig = {
  output: 'standalone',
  // Monorepo: trace files from the repo root so the standalone bundle includes workspace deps.
  outputFileTracingRoot: path.join(import.meta.dirname, '../../'),
  transpilePackages: ['@wedding/ui', '@wedding/schema', '@wedding/game'],
  poweredByHeader: false,
  // Local dev only: no Caddy in front, so forward /api/* to the api (DEV_API_PROXY=http://127.0.0.1:4000).
  async rewrites() {
    const target = process.env.DEV_API_PROXY;
    return target ? [{ source: '/api/:path*', destination: `${target}/:path*` }] : [];
  },
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      // The home page shows a household's RSVP once signed in: never cache it anywhere.
      { source: '/', headers: [{ key: 'Cache-Control', value: 'private, no-store' }] },
      { source: '/play', headers: [{ key: 'Cache-Control', value: 'private, no-store' }] },
      // Admin pages show private data: never cache anywhere (browser, Cloudflare, Caddy).
      { source: '/admin/:path*', headers: [{ key: 'Cache-Control', value: 'private, no-store' }] },
      { source: '/admin', headers: [{ key: 'Cache-Control', value: 'private, no-store' }] },
    ];
  },
};

export default config;
