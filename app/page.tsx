import { Home } from '@/components/Home'
import { Setup } from '@/components/ui/setup'
import { ready } from '@/lib/ready'

export default function Page() {
  return ready ? <Home /> : <Setup />
}
