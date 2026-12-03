import { useEffect, useRef } from 'react'
import { listen } from '@tauri-apps/api/event'
import { useAtomValue } from 'jotai'
import { useLocation } from 'react-router-dom'

import {
  ANALYTICS_ACTIVITY_EVENT,
  trackActivity,
  trackPageview,
  trackSessionAndRetention,
  type AnalyticsWindowType,
} from '~/lib/analytics'
import { settingsStoreAtom, themeStoreAtom } from '~/store'

function resolveWindowType(): AnalyticsWindowType {
  if (typeof window === 'undefined') return 'main'
  if (window.isHistoryWindow) return 'history'
  if (window.isQuickPasteWindow) return 'quickpaste'
  return 'main'
}

/**
 * Tracks session/retention once deviceId + analytics preference are ready,
 * and pageviews on route changes. Mount once near the app root (inside the router).
 *
 * Does not fire until:
 * - hardware/persisted deviceId exists
 * - settings have hydrated (so a saved opt-out cannot be overridden by default-on)
 * - anonymous analytics is enabled
 */
export function useAnalyticsTracking() {
  const { deviceId } = useAtomValue(themeStoreAtom)
  const { isAnalyticsPreferenceReady, isAnonymousAnalyticsEnabled } =
    useAtomValue(settingsStoreAtom)
  const { pathname } = useLocation()
  const sessionTrackedRef = useRef(false)
  const lastPathRef = useRef<string | null>(null)

  useEffect(() => {
    if (!deviceId) return
    if (!isAnalyticsPreferenceReady) return
    if (!isAnonymousAnalyticsEnabled) return

    if (!sessionTrackedRef.current) {
      sessionTrackedRef.current = true
      trackSessionAndRetention(resolveWindowType())
    }

    if (lastPathRef.current === pathname) return
    lastPathRef.current = pathname
    // Path only: query values could contain user data
    trackPageview(pathname)
  }, [
    deviceId,
    isAnalyticsPreferenceReady,
    isAnonymousAnalyticsEnabled,
    pathname,
  ])

  // PasteBar often runs for days, so launch alone would miss most active days
  useEffect(() => {
    window.addEventListener('focus', trackActivity)
    window.addEventListener('online', trackActivity)

    const unlistenActivity = window.isMainWindow
      ? listen(ANALYTICS_ACTIVITY_EVENT, trackActivity)
      : undefined

    return () => {
      window.removeEventListener('focus', trackActivity)
      window.removeEventListener('online', trackActivity)
      unlistenActivity?.then(unlisten => unlisten())
    }
  }, [])
}
