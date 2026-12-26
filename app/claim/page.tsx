import { Claim } from '@/components/phone/Claim'
import { Setup } from '@/components/ui/setup'
import { ready } from '@/lib/ready'

export default function Page() {
  return ready ? <Claim /> : <Setup />
}
