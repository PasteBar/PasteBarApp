const isMac = navigator.userAgent.includes('Mac')

// Ctrl+P opens the print dialog of the browser in the window, and Ctrl+F, Ctrl+G and F3 its search. Also
// when it is a key of PasteBar that is not used at the moment. On a Mac, they are with Cmd, and Ctrl
// moves the cursor in a text. Not with Alt: that can be a letter, as AltGr+P.
window.addEventListener(
  'keydown',
  event => {
    const isWithCtrl = (event.metaKey || (event.ctrlKey && !isMac)) && !event.altKey
    const isBrowserKey = ['p', 'f', 'g'].some(
      letter =>
        event.code === `Key${letter.toUpperCase()}` || event.key.toLowerCase() === letter
    )

    if ((isWithCtrl && isBrowserKey) || event.key === 'F3') {
      event.preventDefault()
    }
  },
  true
)
