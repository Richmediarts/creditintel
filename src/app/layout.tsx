import type { Metadata } from 'next'
import './globals.css'
import './data-panels.css'
import { DashboardShell } from '@/components/layout/DashboardShell'

export const metadata: Metadata = {
  manifest: '/manifest.webmanifest',
  icons: { apple: '/push-192.png' },
  title: 'RETTEEE CreditIntel - Credit Intelligence Dashboard',
  description: 'Forensic credit report analysis and dispute management platform',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="antialiased">
        <DashboardShell>{children}</DashboardShell>
      </body>
    </html>
  )
}
