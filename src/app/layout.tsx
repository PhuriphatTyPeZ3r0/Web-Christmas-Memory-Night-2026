import type { Metadata } from 'next';
import { IBM_Plex_Sans_Thai, Kanit } from 'next/font/google';
import { PartyProvider } from '@/lib/store';
import './globals.css';

const kanit = Kanit({
  subsets: ['thai', 'latin'],
  weight: ['500', '600', '700', '800'],
  variable: '--font-kanit',
  display: 'swap',
});

const ibmPlexThai = IBM_Plex_Sans_Thai({
  subsets: ['thai', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-ibm-plex',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'คืนแห่งความทรงจำ • Christmas Memory Night 2026',
  description:
    '3D Realistic Frozen Aurora WebApp สำหรับปาร์ตี้คริสต์มาส คืนแห่งความทรงจำ 2026 (TV Stage, Mobile Play, Host Console, Archive)',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="th" className={`dark ${kanit.variable} ${ibmPlexThai.variable}`}>
      <body className="font-sans antialiased bg-aurora-sky text-aurora-ink min-h-screen">
        <PartyProvider>{children}</PartyProvider>
      </body>
    </html>
  );
}
