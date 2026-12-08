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
import './globals.css';

export const metadata: Metadata = {
  title: 'Under the tent',
  description: 'Wedding website',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: '#0f241b',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
