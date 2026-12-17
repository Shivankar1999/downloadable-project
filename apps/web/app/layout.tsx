import type { Metadata } from 'next';
import { TRPCProvider } from './trpc-provider';
import './styles.css';

export const metadata: Metadata = {
  title: 'Rota — Thoughtful on-call schedules',
  description: 'Fair on-call planning with timezone-aware shifts and transparent swaps.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <TRPCProvider>{children}</TRPCProvider>
      </body>
    </html>
  );
}
