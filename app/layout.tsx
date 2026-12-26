import type { Metadata, Viewport } from 'next'
import { IBM_Plex_Sans_Thai, Pattaya } from 'next/font/google'
import { ThemeProvider } from 'next-themes'
import { ServiceWorker } from '@/components/ui/install'
import { copy } from '@/lib/copy'
import './globals.css'

const body = IBM_Plex_Sans_Thai({ subsets: ['thai', 'latin'], weight: ['400', '500', '600', '700'], variable: '--font-plex', display: 'swap' })
const display = Pattaya({ subsets: ['thai', 'latin'], weight: '400', variable: '--font-pattaya', display: 'swap' })

const host = process.env.VERCEL_PROJECT_PRODUCTION_URL
export const metadata: Metadata = {
  metadataBase: new URL(host ? `https://${host}` : 'http://localhost:4800'),
  title: copy.app,
  description: copy.about,
  openGraph: { title: copy.app, description: copy.about, images: [{ url: '/art/share.jpg', width: 1200, height: 630 }], locale: 'th_TH', type: 'website' },
  icons: { icon: '/art/icon-192.png', apple: '/art/icon-192.png' },
  appleWebApp: { capable: true, title: copy.short, statusBarStyle: 'black-translucent' },      // white clock on our own red strip
}
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#A1102B' }

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="th" className={`${body.variable} ${display.variable}`} suppressHydrationWarning>
      <body><ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>{children}</ThemeProvider><ServiceWorker /></body>
    </html>
  )
}
