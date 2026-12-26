'use client'
import { useState, type FormEvent } from 'react'
import { copy } from '@/lib/copy'
import { problem } from '@/lib/problems'
import { Mic, useField } from '@/components/ui/bits'

const KEPT = 'karaoke-name'

export function NameForm({ owner, line, enter }: { owner: boolean; line: string; enter: (name: string) => Promise<void> }) {
  const { ref, value: name, set: setName, ready } = useField(KEPT)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const title = owner ? copy.name.owner : copy.name.friend

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    if (!name.trim()) return setError(problem({ message: 'NAME_EMPTY' }).message)
    setBusy(true); setError('')
    try { await enter(name.trim()); localStorage.setItem(KEPT, name.trim()) } catch (x) { setError(problem(x).message); setBusy(false) }
  }
  return (
    <main className="phone">
      <form className="page" onSubmit={submit} noValidate>
        <div className="joinp"><Mic /><h1>{title[0]}<br />{title[1]}</h1><p>{line}</p></div>
        <label htmlFor="nick">{copy.name.label}</label>
        <input id="nick" ref={ref} className="in" value={name} onChange={(e) => setName(e.target.value)} maxLength={16} autoComplete="nickname" placeholder={copy.name.placeholder} aria-describedby="nickErr" aria-invalid={Boolean(error)} />
        <p className="err" id="nickErr" role="alert">{error}</p>
        <button className="btn" disabled={busy || !ready}>{busy ? copy.name.wait : owner ? copy.name.open : copy.name.enter}</button>
        <p className="sub mt-3.5">{copy.name.note}</p>
      </form>
    </main>
  )
}
