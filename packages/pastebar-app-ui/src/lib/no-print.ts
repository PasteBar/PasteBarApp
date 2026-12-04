// Ctrl+P opens the print dialog of the browser in the window, also when it is a key of PasteBar that
// is not used at the moment. Not with Alt: that can be a letter, as AltGr+P.
window.addEventListener(
  'keydown',
  event => {
    const isP = event.code === 'KeyP' || event.key.toLowerCase() === 'p'
    if (isP && (event.ctrlKey || event.metaKey) && !event.altKey) {
      event.preventDefault()
    }
  },
  true
)
