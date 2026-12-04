import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'EDUSPHERE — Universal Educational Resource Hub',
  description: 'A universal workspace for educators, learning resources, curriculum and AI-assisted teaching.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
