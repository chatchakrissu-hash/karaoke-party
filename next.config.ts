import type { NextConfig } from 'next'

const config: NextConfig = {
  output: process.env.KARAOKE_PROGRAM ? 'standalone' : undefined,         // the Windows program: windows/build.mjs
  allowedDevOrigins: ['localhost', '127.0.0.1', '*.localhost'],
  poweredByHeader: false,
  devIndicators: false,                                   // its floating button sits on top of the phone's first tab
  headers: async () => [
    {
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Frame-Options', value: 'DENY' },
        // YouTube refuses to play when a page hides where it is
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      ],
    },
    // an old copy of this file would keep an installed app on an old version
    { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' }] },
    // a room's address is an invitation: keep it out of search engines
    { source: '/(r|claim|tv|new)/:path*', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] },
  ],
}

export default config
