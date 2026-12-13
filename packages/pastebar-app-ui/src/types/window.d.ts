import { Prism } from 'prismjs'

declare global {
  interface Window {
    __locale__: string
    markdown: unknown
    isMainWindow: boolean
    isHistoryWindow: boolean
    isQuickPasteWindow: boolean
    /** Hidden until the user opens it. See quick_paste.rs */
    isQuickPastePrepared?: boolean
    // The mode Quick Paste was opened in: 'history' or 'clips'
    quickPasteMode?: string
    highlighter: unknown
    PasteBar: {
      APP_UI_VERSION: string
      APP_VERSION: string
      BUILD_DATE: string
      MAC_STORE: boolean
    }
  }
}

declare module 'i18next' {
  interface TypeOptions {
    returnNull: false
    allowObjectInHTMLChildren: false
  }
  export function t<T>(s: string): T
}
