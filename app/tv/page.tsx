import { connection } from 'next/server'
import { Tv } from '@/components/tv/Tv'
import { Setup } from '@/components/ui/setup'
import { ready } from '@/lib/ready'
import { searchOn } from '@/lib/server'

export default async function Page() {
  await connection()                                       // the owner's phone books from this page too: read the YouTube key now, not when the site was built
  return ready ? <Tv searchOn={searchOn()} /> : <Setup />
}
