import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
// Self-hosted fonts for the theme presets (packages/ui/src/tokens.css). Browsers only download
// the files a page actually uses, so unused presets cost nothing.
import '@fontsource/cormorant-garamond/latin-500.css';
import '@fontsource/cormorant-garamond/latin-600.css';
import '@fontsource/cormorant-garamond/latin-700.css';
import '@fontsource-variable/nunito-sans/wght.css';
import '@fontsource-variable/fraunces/wght.css';
import '@fontsource-variable/karla/wght.css';
import '@fontsource-variable/unbounded/wght.css';
import '@fontsource-variable/space-grotesk/wght.css';
import '@fontsource/press-start-2p/latin-400.css';
import '@fontsource-variable/caveat/wght.css';
// The Wedding Gazette (guest site).
import '@fontsource/unifrakturmaguntia/latin-400.css';
import '@fontsource/abril-fatface/latin-400.css';
import '@fontsource/old-standard-tt/latin-400.css';
import '@fontsource/old-standard-tt/latin-400-italic.css';
import '@fontsource/old-standard-tt/latin-700.css';
import '@fontsource/special-elite/latin-400.css';
import './globals.css';

export const metadata: Metadata = {
  title: 'The Wedding Gazette',
  description: 'Wedding website',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: '#070c09',
  width: 'device-width',
  initialScale: 1,
  // Lets the game keep its controls clear of the iPhone's bars (env(safe-area-inset-*)).
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
