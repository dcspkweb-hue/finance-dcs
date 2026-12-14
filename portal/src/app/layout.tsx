import './globals.css';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Mutual Funds CRM',
  description: 'AI email investor desk and CRM for a mutual fund manager',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
