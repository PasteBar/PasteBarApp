const EVENT = 'type-in-global-search'

/** The letter or number that somebody types while no field has the cursor */
export function getTypedLetter(event: KeyboardEvent) {
  const isInField =
    event.target instanceof HTMLElement &&
    event.target.closest('input, textarea, select, [contenteditable="true"], [role="menu"]')
  const isLetter =
    !event.defaultPrevented &&
    !isInField &&
    // Text that an input method is still composing is not a typed letter
    !event.isComposing &&
    event.keyCode !== 229 &&
    !event.metaKey &&
    // AltGr, which types letters as ł, is both
    ((!event.ctrlKey && !event.altKey) || event.getModifierState('AltGraph')) &&
    /^[\p{L}\p{N}]$/u.test(event.key) &&
    // Not behind a menu or a question
    document.body.style.pointerEvents !== 'none'
  return isLetter ? event.key : undefined
}

/** Opens the search for boards and clips with this letter */
export function typeInGlobalSearch(letter: string) {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: letter }))
}

export function listenToGlobalSearchTyping(type: (letter: string) => void) {
  const handle = (event: Event) => type((event as CustomEvent<string>).detail)
  window.addEventListener(EVENT, handle)
  return () => window.removeEventListener(EVENT, handle)
}
