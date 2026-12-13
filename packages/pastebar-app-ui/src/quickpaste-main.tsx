import { StrictMode, useEffect } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ReactQueryDevtools } from '@tanstack/react-query-devtools'
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { MAX_RETRIES, REACTQUERY_DEVTOOLS } from '~/constants'
import i18n, { i18nReady, switchLanguage } from '~/locales'
import { createRoot } from 'react-dom/client'
import type { ErrorPayload } from 'vite'

import { ThemeProvider } from '~/components/theme-provider'

import '~/components/libs/simplebar-react/simplebar.css'
import './styles/overlayscrollbars.css'
import './styles/globals.css'

import { ErrorBoundary, type FallbackProps } from 'react-error-boundary'

import { TooltipProvider } from '~/components/ui/tooltip'

import { fallbackRender, rememberComponentStack } from './error'
import QuickPasteApp from './QuickPasteApp'

import '~/lib/no-browser-keys'

import { themeStore } from './store/themeStore'
import { uiStore } from './store/uiStore'

/**
 * The error page counts as a started page too: otherwise quick_paste.rs replaces a prepared window after a second,
 * also while the error is being reported
 */
function QuickPasteErrorPage(props: FallbackProps) {
  useEffect(() => {
    if (window.isQuickPastePrepared) invoke('quickpaste_page_started')
  }, [])
  return fallbackRender(props)
}

const queryClient = new QueryClient({
  defaultOptions: {
    mutations: {
      networkMode: 'always',
    },
    queries: {
      networkMode: 'always',
      gcTime: REACTQUERY_DEVTOOLS ? 600 : 1000 * 60 * 60 * 1,
      retry: MAX_RETRIES,
      retryDelay: attemptIndex => Math.min(2000 * 2 ** attemptIndex, 30000),
    },
  },
})

function start() {
  createRoot(document.getElementById('root') as HTMLElement).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
          <TooltipProvider>
            {import.meta.env.DEV ? (
              <QuickPasteApp />
            ) : (
              // As in the other windows: an error shows the error page, not an empty window
              <ErrorBoundary
                FallbackComponent={QuickPasteErrorPage}
                onError={rememberComponentStack}
              >
                <QuickPasteApp />
              </ErrorBoundary>
            )}
          </TooltipProvider>
        </ThemeProvider>
      </QueryClientProvider>
    </StrictMode>
  )
}

/** A prepared window is hidden, and can wait for hours until the user opens it. */
async function startWhenOpened() {
  let isStarted = false
  const startOnce = async (mode?: string) => {
    if (isStarted) return
    isStarted = true
    // The mode it was opened in, for its page
    if (mode) window.quickPasteMode = mode

    // The texts of the language that the page started with
    await i18nReady.catch(() => {})
    // They were read when the page was loaded
    uiStore.persist?.rehydrate()
    themeStore.persist?.rehydrate()
    // Only when it was changed, because that also saves it
    const language = localStorage.getItem('i18nextLng')
    if (language && language !== i18n.language) {
      await switchLanguage(language)
    }
    start()
  }

  await listen<string>('quickpaste-opened', ({ payload }) => startOnce(payload))
  if (await invoke<boolean>('is_quickpaste_open')) {
    startOnce()
  }
}

if (window.isQuickPastePrepared) {
  startWhenOpened()
} else {
  // After the texts of the language are loaded. Also if that fails: then in English
  i18nReady.finally(start)
}

if (import.meta.env.DEV) {
  const showErrorOverlay = (err: Partial<ErrorPayload['err']>) => {
    if (!err || !err.message) return

    const ErrorOverlay = customElements.get('vite-error-overlay')
    if (ErrorOverlay == null) return
    document.body.appendChild(new ErrorOverlay(err))
  }

  window.addEventListener('error', ({ error }) => showErrorOverlay(error))
  window.addEventListener('unhandledrejection', ({ reason }) => showErrorOverlay(reason))
}
