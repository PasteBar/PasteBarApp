import { emit } from '@tauri-apps/api/event'

import { settingsStore } from '~/store/settingsStore'
import { themeStore } from '~/store/themeStore'

export type AnalyticsProps = Record<
  string,
  string | number | boolean | null | undefined
>

export type AnalyticsWindowType = 'main' | 'history' | 'quickpaste'

/** Plausible site, also used as the origin of the page URLs we report. */
const ANALYTICS_DOMAIN = 'app.pastebar.app'
const APP_ANALYTICS_ORIGIN = `https://${ANALYTICS_DOMAIN}`

const ANALYTICS_ENDPOINT = 'https://stats.pastebar.app/api/event'

const STORAGE = {
  dailyActive: 'pb_analytics_daily_active',
  weeklyActive: 'pb_analytics_weekly_active',
  monthlyActive: 'pb_analytics_monthly_active',
  firstOpen: 'pb_analytics_first_open',
  sessionOpenPrefix: 'pb_analytics_session_open_',
  historyCopyDay: 'pb_analytics_day_history_copy',
  clipCopyDay: 'pb_analytics_day_clip_copy',
  textCopyDay: 'pb_analytics_day_text_copy',
  settingsDay: 'pb_analytics_day_settings',
  updateAvailableDay: 'pb_analytics_day_update_available',
  menuPasteDay: 'pb_analytics_day_menu_paste',
  clipStarredDay: 'pb_analytics_day_clip_starred',
  historyStarredDay: 'pb_analytics_day_history_starred',
  searchUsedDay: 'pb_analytics_day_search_used',
} as const

/** Events being sent right now, so that concurrent calls do not send them twice. */
const pendingKeys = new Set<string>()

/** If a request never finishes, allow a later retry. */
const REQUEST_TIMEOUT_MS = 15_000

/** How often a window may report activity. */
const ACTIVITY_INTERVAL_MS = 60_000

/** UTC calendar day, e.g. 2026-03-15 */
function utcDayKey(): string {
  return new Date().toISOString().slice(0, 10)
}

/** ISO week key in UTC, e.g. 2026-W12 (ISO strings do not include week numbers) */
function utcWeekKey(): string {
  const d = new Date()
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
  const dayNum = target.getUTCDay() || 7
  target.setUTCDate(target.getUTCDate() + 4 - dayNum)
  const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1))
  const weekNo = Math.ceil(((target.getTime() - yearStart.getTime()) / 86400000 + 1) / 7)
  return `${target.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`
}

/** UTC calendar month, e.g. 2026-03 */
function utcMonthKey(): string {
  return new Date().toISOString().slice(0, 7)
}

function cleanProps(props: AnalyticsProps): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {}
  for (const [key, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === '') continue
    out[key] = value
  }
  return out
}

function getDeviceId(): string {
  return themeStore.getState().deviceId || ''
}

/**
 * True only after this webview has loaded settings from the DB (or received a
 * cross-window sync of the analytics preference). Until then, product tracking
 * must not treat the in-memory default as a real opt-in.
 */
export function isAnalyticsPreferenceReady(): boolean {
  try {
    return settingsStore.getState().isAnalyticsPreferenceReady === true
  } catch {
    return false
  }
}

/**
 * User preference (default true after hydrate). When false, no events are sent.
 *
 * Before settings hydrate, returns **false** (do not send) so opted-out users
 * with a persisted deviceId cannot emit startup events on launch.
 */
export function isAnonymousAnalyticsEnabled(): boolean {
  try {
    if (!isAnalyticsPreferenceReady()) {
      return false
    }
    // The opt-out of the Plausible script that PasteBar used before
    if (localStorage.getItem('plausible_ignore') === 'true') {
      return false
    }
    return settingsStore.getState().isAnonymousAnalyticsEnabled !== false
  } catch {
    return false
  }
}

function resolveOsLabel(): string {
  // Not uiStore: it assumes macOS until the async OS check finishes
  const { userAgent } = navigator
  if (/Windows/.test(userAgent)) return 'Windows'
  if (/Macintosh/.test(userAgent)) return 'macOS'
  if (/Linux/.test(userAgent)) return 'Linux'
  return 'unknown'
}

function buildCommonProps(
  extra?: AnalyticsProps
): Record<string, string | number | boolean> | null {
  const deviceId = getDeviceId()
  if (!deviceId) return null

  return cleanProps({
    deviceId,
    version: typeof APP_VERSION !== 'undefined' ? APP_VERSION : 'unknown',
    os: resolveOsLabel(),
    ...extra,
  })
}

/**
 * The only place that contacts the analytics server.
 *
 * Posts to the Plausible events API instead of loading Plausible's script. The
 * script sends engagement events by itself when a window is hidden or shown, so
 * it would keep reporting after the user turned analytics off.
 */
async function sendEvent(
  name: string,
  path: string,
  props: Record<string, string | number | boolean>
): Promise<boolean> {
  if (!isAnonymousAnalyticsEnabled()) return false

  try {
    const response = await fetch(ANALYTICS_ENDPOINT, {
      method: 'POST',
      // text/plain avoids a CORS preflight request
      headers: { 'Content-Type': 'text/plain' },
      keepalive: true,
      // Every request ends, so an event is never left marked as being sent
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      body: JSON.stringify({
        n: name,
        u: `${APP_ANALYTICS_ORIGIN}${path}`,
        d: ANALYTICS_DOMAIN,
        p: props,
      }),
    })
    return response.ok
  } catch {
    return false
  }
}

/**
 * Send an event with deviceId, version and os attached.
 * No-ops until deviceId is ready, and when the user turned analytics off.
 * Returns whether a request was started. onSuccess runs only on confirmed
 * delivery; onFailure when the request fails (so once-per-period helpers can
 * clear in-flight locks and retry later).
 */
export function trackEvent(
  name: string,
  props?: AnalyticsProps,
  onSuccess?: () => void,
  onFailure?: () => void
): boolean {
  if (!isAnonymousAnalyticsEnabled()) return false

  const common = buildCommonProps(props)
  if (!common) return false

  sendEvent(name, window.location.pathname, common).then(isDelivered => {
    if (isDelivered) {
      onSuccess?.()
    } else {
      onFailure?.()
    }
  })
  return true
}

/** Manual pageview with an explicit React Router path. */
export function trackPageview(path: string): boolean {
  if (!isAnonymousAnalyticsEnabled()) return false

  const normalized = path.startsWith('/') ? path : `/${path}`
  const common = buildCommonProps({ path })
  if (!common) return false

  sendEvent('pageview', normalized, common)
  return true
}

/**
 * Send an event once per stored value, for example once per day.
 * The value is stored only after confirmed delivery, so a failed send is retried
 * on the next call.
 */
function trackOnce(
  name: string,
  storage: Storage,
  storageKey: string,
  value: string,
  props?: AnalyticsProps
): void {
  if (pendingKeys.has(storageKey) || storage.getItem(storageKey) === value) return

  const release = () => pendingKeys.delete(storageKey)

  pendingKeys.add(storageKey)
  const isStarted = trackEvent(
    name,
    props,
    () => {
      storage.setItem(storageKey, value)
      release()
    },
    release
  )
  if (!isStarted) release()
}

/** Send an event at most once per UTC calendar day. */
export function trackOncePerDay(
  name: string,
  storageKey: string,
  props?: AnalyticsProps
): void {
  const day = utcDayKey()
  trackOnce(name, localStorage, storageKey, day, { ...props, day })
}

/** Sent by the other windows so that the main window counts their activity. */
export const ANALYTICS_ACTIVITY_EVENT = 'analytics-activity'

/**
 * Count this device as active for the current UTC day, week and month.
 *
 * Safe to call on any activity: each period is sent at most once, and a failed
 * send is retried on the next call. Only the main window sends these, because
 * every window has its own in-flight locks and two could otherwise report the
 * same device at once. It always exists while PasteBar runs.
 */
export function trackActivity(): void {
  if (!window.isMainWindow) {
    emit(ANALYTICS_ACTIVITY_EVENT)
    return
  }

  trackOncePerDay('Daily Active', STORAGE.dailyActive)

  const week = utcWeekKey()
  trackOnce('Weekly Active', localStorage, STORAGE.weeklyActive, week, { period: week })

  const month = utcMonthKey()
  trackOnce('Monthly Active', localStorage, STORAGE.monthlyActive, month, {
    period: month,
  })

  // Existing users do not have the storage key either, so check for a real first run
  if (settingsStore.getState().isFirstRun === true) {
    trackOnce('First Open', localStorage, STORAGE.firstOpen, '1')
  }
}

function trackSessionOpen(windowType: AnalyticsWindowType): void {
  const storageKey = `${STORAGE.sessionOpenPrefix}${windowType}`
  trackOnce('App Open', sessionStorage, storageKey, '1', { window: windowType })
}

/**
 * Report activity while the user works in this window. PasteBar often runs for
 * days, so its launch alone would miss most active days. This also retries what
 * could not be sent at launch. Returns a function that stops listening.
 */
export function watchActivity(windowType: AnalyticsWindowType): () => void {
  let lastReportedAt = 0

  const report = () => {
    const now = Date.now()
    if (!isAnonymousAnalyticsEnabled() || now - lastReportedAt < ACTIVITY_INTERVAL_MS) {
      return
    }
    lastReportedAt = now
    trackSessionOpen(windowType)
    trackActivity()
  }

  window.addEventListener('pointerdown', report, true)
  window.addEventListener('keydown', report, true)

  return () => {
    window.removeEventListener('pointerdown', report, true)
    window.removeEventListener('keydown', report, true)
  }
}

/**
 * Call once per window when deviceId becomes available.
 *
 * How to read in Plausible:
 * - Daily Active count ≈ DAU (1 event / device / UTC day)
 * - Monthly Active count ≈ MAU (1 event / device / UTC month)
 * - Stickiness (DAU/MAU) ≈ Daily Active / Monthly Active over the same range
 * - Weekly Active for WAU
 * - App Open for session frequency (1 / webview session)
 * - First Open for new installs
 */
export function trackSessionAndRetention(
  windowType: AnalyticsWindowType = 'main'
): void {
  if (!getDeviceId()) return

  const base = { window: windowType }

  trackSessionOpen(windowType)
  trackActivity()

  if (windowType === 'history') {
    // Keep legacy goal name for existing Plausible dashboards
    trackEvent('History Separate Window', base)
  } else if (windowType === 'quickpaste') {
    trackEvent('Quick Paste Open', base)
  } else {
    trackEvent('App Start', base)
  }
}

// ─── Feature / engagement helpers ───────────────────────────────────────────

export function trackSettingsOpened(section?: string): void {
  trackOncePerDay('Settings Opened', STORAGE.settingsDay, {
    section: section || 'root',
  })
}

export function trackCollectionCreated(): void {
  trackEvent('Collection Created')
}

export function trackClipCreated(): void {
  trackEvent('Clip Created')
}

export function trackHistoryCopy(): void {
  trackOncePerDay('History Copy', STORAGE.historyCopyDay)
}

export function trackClipCopy(): void {
  trackOncePerDay('Clip Copy', STORAGE.clipCopyDay)
}

export function trackTextCopy(): void {
  trackOncePerDay('Text Copy', STORAGE.textCopyDay)
}

export function trackUpdateAvailable(version?: string): void {
  trackOncePerDay('Update Available', STORAGE.updateAvailableDay, {
    updateVersion: version,
  })
}

export function trackOnboardingCompleted(language?: string): void {
  trackEvent('Onboarding Completed', { language: language || undefined })
}

export function trackTourCompleted(tourName?: string): void {
  trackEvent('Tour Completed', { tour: tourName || undefined })
}

/** Tray / system menu paste or copy without opening the main UI. */
export function trackMenuPasteUsed(): void {
  trackActivity()
  trackOncePerDay('Menu Item Used', STORAGE.menuPasteDay)
}

/** Power-user: star/favorite a clip (once per UTC day). */
export function trackClipStarred(): void {
  trackOncePerDay('Clip Starred', STORAGE.clipStarredDay)
}

/** Power-user: star/favorite a history item (once per UTC day). */
export function trackHistoryStarred(): void {
  trackOncePerDay('History Starred', STORAGE.historyStarredDay)
}

/** Discovery: search used in history/menu/quick paste (once per UTC day). */
export function trackSearchUsed(): void {
  trackOncePerDay('Search Used', STORAGE.searchUsedDay)
}
