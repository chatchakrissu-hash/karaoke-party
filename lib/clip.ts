/**
 * Copies text. Browsers hide the clipboard from a page on plain http, which is what the Windows program is on Wi-Fi,
 * so there the old way is used: select it in a box and copy. The box goes beside the pressed button, because an open
 * sheet takes the focus back from anything outside itself. False: the person has to copy it themself.
 */
export async function copyText(text: string, near: HTMLElement): Promise<boolean> {
  if (navigator.clipboard) return navigator.clipboard.writeText(text).then(() => true, () => false)
  const box = document.createElement('textarea')
  box.value = text; box.readOnly = true; box.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px'
  near.after(box)
  box.focus(); box.select(); box.setSelectionRange(0, text.length)
  const done = document.execCommand('copy')
  box.remove(); near.focus()
  return done
}
