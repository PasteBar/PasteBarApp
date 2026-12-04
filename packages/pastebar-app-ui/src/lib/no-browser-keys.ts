const isMac = navigator.userAgent.includes('Mac')

// Ctrl+P opens the print dialog of the browser in the window, and Ctrl+F, Ctrl+G and F3 its search. Also
// when it is a key of PasteBar that is not used at the moment. Not with Alt: that can be a letter, as
// AltGr+P.
window.addEventListener(
  'keydown',
  event => {
    const isKey = (letter: string) =>
      event.code === `Key${letter.toUpperCase()}` || event.key.toLowerCase() === letter
    const isWithCtrl = (event.ctrlKey || event.metaKey) && !event.altKey
    // On a Mac, Ctrl+F moves the cursor in a text
    const isFind = (isKey('f') || isKey('g')) && (event.metaKey || !isMac)

    if ((isWithCtrl && (isKey('p') || isFind)) || event.key === 'F3') {
      event.preventDefault()
    }
  },
  true
)
