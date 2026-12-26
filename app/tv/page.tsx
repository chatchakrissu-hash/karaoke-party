import { Tv } from '@/components/tv/Tv'
import { Setup } from '@/components/ui/setup'
import { ready } from '@/lib/ready'

export default function Page() {
  return ready ? <Tv /> : <Setup />
}
