import React from 'react';
import { Inter } from 'next/font/google';
import AppProviders from '@/components/AppProviders';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
});

export const metadata = {
  title: 'Rahat City Scan Center — Diagnostic Imaging & Radiology Management',
  description: 'Rahat City Scan Center — Diagnostic Imaging, Hitachi CT DICOM & Radiology Portal',
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  themeColor: '#0b4f6c',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={inter.className}>
      <body>
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
