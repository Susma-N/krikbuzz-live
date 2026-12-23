import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Krikbuzz Live — Real-Time Cricket Match Centre',
  description:
    'Live ball-by-ball cricket scores, AI commentary, next-over predictions, moderated fan chat, and grounded Ask the Match intelligence.',
};

export const viewport: Viewport = {
  themeColor: '#0B0D10',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#0B0D10] text-[#F4F6F8] stadium-bg selection:bg-[#C8FF00] selection:text-[#0B0D10]">
        {children}
      </body>
    </html>
  );
}
