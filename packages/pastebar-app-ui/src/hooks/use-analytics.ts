import { useEffect, useRef } from 'react'
import { useAtomValue } from 'jotai'
import { useLocation } from 'react-router-dom'

import {
  listenToOtherWindows,
  trackPageview,
  trackWindowOpened,
  watchActivity,
} from '~/lib/analytics'
import { settingsStoreAtom, themeStoreAtom } from '~/store'

/** Mount once near the root of the main and history windows, inside the router. */
export function useAnalyticsTracking() {
  const { deviceId } = useAtomValue(themeStoreAtom)
  const { isAnalyticsPreferenceReady } = useAtomValue(settingsStoreAtom)
  const { pathname } = useLocation()
  const isOpenTrackedRef = useRef(false)

  // Nothing can be sent before these are known
  const isReady = Boolean(deviceId) && isAnalyticsPreferenceReady

  useEffect(() => {
    if (!isReady || isOpenTrackedRef.current) return
    isOpenTrackedRef.current = true
    trackWindowOpened(window.isMainWindow ? 'main' : 'history')
  }, [isReady])

  useEffect(() => {
    if (isReady) {
      trackPageview(pathname)
    }
  }, [isReady, pathname])

  useEffect(() => watchActivity(), [])

  useEffect(() => {
    if (window.isMainWindow) {
      return listenToOtherWindows()
    }
  }, [])
}
