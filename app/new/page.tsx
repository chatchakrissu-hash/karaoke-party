import { NewRoom } from '@/components/phone/NewRoom'
import { Setup } from '@/components/ui/setup'
import { ready } from '@/lib/ready'

export default function Page() {
  return ready ? <NewRoom /> : <Setup />
}
