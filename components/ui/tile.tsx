import type { LucideIcon } from 'lucide-react'

/** One square of a menu: a round coloured icon with its name under it. `span` columns wide puts them side by side instead. */
export function Tile({ icon: Icon, tone, label, note, span = 1, onClick }: { icon: LucideIcon; tone: 'teal' | 'yellow' | 'red' | 'plain'; label: string; note?: string; span?: 1 | 2 | 3; onClick: () => void }) {
  return (
    <button className={`tile ${span > 1 ? 'lead' : ''}`} data-tone={tone} style={{ gridColumn: `span ${span}` }} onClick={onClick}>
      <span className="dot"><Icon className="i" aria-hidden /></span>
      <span className="name"><b>{label}</b>{note && <small> {note}</small>}</span>
    </button>
  )
}
