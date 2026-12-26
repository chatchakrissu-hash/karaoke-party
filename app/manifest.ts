import type { MetadataRoute } from 'next'
import { copy } from '@/lib/copy'

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/', scope: '/', start_url: '/', name: copy.app, short_name: copy.short, description: copy.about, lang: 'th',
    display: 'standalone', background_color: '#A1102B', theme_color: '#A1102B', categories: ['music', 'entertainment'],
    icons: [
      { src: '/art/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/art/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/art/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },      // the microphone keeps inside the middle, so round icons do not cut it
    ],
    shortcuts: [{ name: copy.home.create, url: '/new', icons: [{ src: '/art/icon-192.png', sizes: '192x192', type: 'image/png' }] }],
    screenshots: [
      { src: '/art/shot-home.webp', sizes: '780x1560', type: 'image/webp', form_factor: 'narrow', label: copy.home.phoneLine },
      { src: '/art/shot-cheer.webp', sizes: '780x1560', type: 'image/webp', form_factor: 'narrow', label: copy.cheer.idle },
    ],
  }
}
