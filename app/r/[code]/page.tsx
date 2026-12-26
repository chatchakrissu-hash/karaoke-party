import { connection } from 'next/server'
import { Phone } from '@/components/phone/Phone'
import { Setup } from '@/components/ui/setup'
import { ready } from '@/lib/ready'
import { searchOn } from '@/lib/server'

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  await connection()                                       // read the YouTube key now, not when the site was built
  const { code } = await params
  return ready ? <Phone code={code.toUpperCase().slice(0, 6)} searchOn={searchOn()} /> : <Setup />
}
