import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Employee Attendance KPIs | Individual Analytics',
  description:
    'Individual employee monthly attendance KPI dashboard with SQL Server integration, punch-level late check-in and early check-out tracking.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="min-h-screen bg-[#f6f8fb] text-slate-900 antialiased">{children}</body>
    </html>
  );
}
