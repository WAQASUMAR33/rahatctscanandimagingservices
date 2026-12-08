import React from 'react';
import { Inter, Plus_Jakarta_Sans } from 'next/font/google';
import AppProviders from '@/components/AppProviders';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-inter',
  display: 'swap',
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['500', '600', '700', '800'],
  variable: '--font-jakarta',
  display: 'swap',
});

export const metadata = {
  title: 'Rahat CT Scan & Imaging Services — Diagnostic Imaging & Radiology Management',
  description: 'Rahat CT Scan & Imaging Services — Diagnostic Imaging, Hitachi CT DICOM & Radiology Portal',
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  themeColor: '#072636',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${inter.variable} ${jakarta.variable} ${inter.className}`}>
      <body>
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
