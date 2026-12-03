import { emit, listen } from '@tauri-apps/api/event'

import { getBoolSetting } from '~/lib/commands'

import { settingsStore } from '~/store/settingsStore'
import { themeStore } from '~/store/themeStore'

/*
 * Usage statistics. Nothing is sent when the user turns them off.
 *
 * Only the main window contacts the server. It exists as long as PasteBar runs,
 * so it alone decides whether statistics are on and what was already sent. The
 * other windows tell it what happened.
 */

type AnalyticsProps = Record<string, string | number | boolean | undefined>

type AnalyticsEvent = {
  name: string
  /** Page path to report */
  path: string
  props?: AnalyticsProps
  /** Send only once for this value, for example once per day */
  once?: { key: string; value: string }
  /** Send again later if it could not be delivered */
  isRetried?: boolean
}

export type AnalyticsWindowType = 'main' | 'history' | 'quickpaste'

/** Plausible site, also used as the origin of the page URLs we report. */
const ANALYTICS_DOMAIN = 'app.pastebar.app'
const ANALYTICS_ENDPOINT = 'https://stats.pastebar.app/api/event'

export const QUICK_PASTE_PATH = '/quickpaste'

const TRACK_EVENT = 'analytics-track'
const ACTIVITY_EVENT = 'analytics-activity'

const REQUEST_TIMEOUT_MS = 15_000

/** How often a window reports that it is being used. */
const ACTIVITY_INTERVAL_MS = 60_000

/** Also used by the Plausible script that PasteBar had before */
const OPT_OUT_KEY = 'plausible_ignore'

/**
 * An opt-out is also kept outside the database. Restoring a backup from before it must not
 * turn statistics on again.
 */
export function isAnalyticsAllowed(savedValue: boolean | null | undefined): boolean {
  try {
    return savedValue !== false && localStorage.getItem(OPT_OUT_KEY) !== 'true'
  } catch {
    // It may be there, but it cannot be read
    return false
  }
}

export function rememberAnalyticsChoice(isEnabled: boolean): void {
  try {
    if (isEnabled) {
      localStorage.removeItem(OPT_OUT_KEY)
    } else {
      localStorage.setItem(OPT_OUT_KEY, 'true')
    }
  } catch {
    // The choice is in the database
  }
}

// Storage can be unavailable or full, which must never break copy and paste

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Remembered in memory until PasteBar quits
  }
}

/** UTC calendar day, e.g. 2026-03-15 */
function utcDayKey(): string {
  return new Date().toISOString().slice(0, 10)
}

/** ISO week in UTC, e.g. 2026-W12 */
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

function getOsLabel(): string {
  // Not uiStore: it assumes macOS until the async OS check finishes
  const { userAgent } = navigator
  if (/Windows/.test(userAgent)) return 'Windows'
  if (/Macintosh/.test(userAgent)) return 'macOS'
  if (/Linux/.test(userAgent)) return 'Linux'
  return 'unknown'
}

// ─── Main window ─────────────────────────────────────────────────────────────

/** Events being sent right now, so that they are not sent twice. */
const pendingKeys = new Set<string>()

/** What was delivered, in case it cannot be written to storage. */
const deliveredValues = new Map<string, string>()

function getDeliveredValue(key: string): string | null {
  return deliveredValues.get(key) ?? readStorage(key)
}

/** To be sent again when PasteBar is used, for example after starting offline. */
const undeliveredEvents: AnalyticsEvent[] = []

async function post(event: AnalyticsEvent, deviceId: string): Promise<boolean> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)

  try {
    const response = await fetch(ANALYTICS_ENDPOINT, {
      method: 'POST',
      // text/plain avoids a CORS preflight request
      headers: { 'Content-Type': 'text/plain' },
      signal: controller.signal,
      body: JSON.stringify({
        n: event.name,
        u: `https://${ANALYTICS_DOMAIN}${event.path}`,
        d: ANALYTICS_DOMAIN,
        p: { deviceId, version: APP_VERSION, os: getOsLabel(), ...event.props },
      }),
    })
    return response.ok
  } catch {
    return false
  } finally {
    clearTimeout(timeout)
  }
}

/**
 * What is saved, whatever this window remembers: it can miss a change that was made in
 * another window while it was loading.
 */
async function isEnabledInSavedSettings(): Promise<boolean> {
  try {
    return isAnalyticsAllowed(await getBoolSetting('isAnonymousAnalyticsEnabled'))
  } catch {
    return false
  }
}

function isEnabledInThisWindow(): boolean {
  const { isAnalyticsPreferenceReady, isAnonymousAnalyticsEnabled } =
    settingsStore.getState()
  // Until the settings are loaded the user may have turned statistics off
  return isAnalyticsPreferenceReady && isAnonymousAnalyticsEnabled
}

function canSend(): boolean {
  return Boolean(themeStore.getState().deviceId) && isEnabledInThisWindow()
}

/** The only place that sends anything. */
async function send(event: AnalyticsEvent): Promise<void> {
  const { deviceId } = themeStore.getState()
  if (!canSend()) return

  const { once } = event
  // With the value, so that the first use after midnight does not wait for the day before
  const pendingKey = once ? `${once.key}=${once.value}` : ''
  const previousValue = once ? getDeliveredValue(once.key) : null
  if (once) {
    if (pendingKeys.has(pendingKey) || previousValue === once.value) return
    pendingKeys.add(pendingKey)
  }

  const isAllowed = (await isEnabledInSavedSettings()) && isEnabledInThisWindow()
  const isDelivered = isAllowed && (await post(event, deviceId))

  if (once) {
    // Remembered only after delivery, so a failed send is retried the next time. A newer
    // day, week or month that was delivered in the meantime stays.
    const currentValue = getDeliveredValue(once.key)
    const isReplacedByNewer =
      currentValue !== previousValue && (currentValue ?? '') > once.value
    if (isDelivered && !isReplacedByNewer) {
      deliveredValues.set(once.key, once.value)
      writeStorage(once.key, once.value)
    }
    pendingKeys.delete(pendingKey)
  } else if (isAllowed && !isDelivered && event.isRetried) {
    undeliveredEvents.push(event)
  }
}

function countActiveDevice(): void {
  undeliveredEvents.splice(0).forEach(send)

  const path = '/'
  const day = utcDayKey()
  const week = utcWeekKey()
  const month = utcMonthKey()

  send({
    name: 'Daily Active',
    path,
    props: { day },
    once: { key: 'pb_analytics_daily_active', value: day },
  })
  send({
    name: 'Weekly Active',
    path,
    props: { period: week },
    once: { key: 'pb_analytics_weekly_active', value: week },
  })
  send({
    name: 'Monthly Active',
    path,
    props: { period: month },
    once: { key: 'pb_analytics_monthly_active', value: month },
  })
}

/** Call once in the main window. Returns a function that stops listening. */
export function listenToOtherWindows(): () => void {
  const unlisteners = [
    listen<AnalyticsEvent>(TRACK_EVENT, ({ payload }) => {
      send(payload)
    }),
    listen(ACTIVITY_EVENT, countActiveDevice),
  ]
  return () => {
    unlisteners.forEach(unlisten => unlisten.then(stop => stop()))
  }
}

// ─── Every window ────────────────────────────────────────────────────────────

function track(name: string, options: Omit<AnalyticsEvent, 'name' | 'path'> = {}): void {
  // The file that Quick Paste is loaded from has a different name than its page
  const path = window.isQuickPasteWindow ? QUICK_PASTE_PATH : window.location.pathname
  trackOnPath(name, path, options)
}

function trackOnPath(
  name: string,
  path: string,
  options: Omit<AnalyticsEvent, 'name' | 'path'> = {}
): void {
  const event: AnalyticsEvent = { name, path, ...options }
  if (window.isMainWindow) {
    send(event)
  } else {
    emit(TRACK_EVENT, event).catch(() => {})
  }
}

/** Track at most once per UTC day. */
function trackDaily(name: string, key: string, props?: AnalyticsProps): void {
  const day = utcDayKey()
  track(name, {
    props: { ...props, day },
    once: { key: `pb_analytics_day_${key}`, value: day },
  })
}

/** Count this device as active for the current day, week and month. */
function trackActivity(): void {
  if (window.isMainWindow) {
    countActiveDevice()
  } else {
    emit(ACTIVITY_EVENT).catch(() => {})
  }
}

/**
 * Count activity while the user works in this window. PasteBar often runs for
 * days and can start hidden at login, so a launch says little about use.
 * Returns a function that stops listening.
 */
export function watchActivity(): () => void {
  let lastReportedAt = 0
  let lastReportedDay = ''

  const report = () => {
    // Nothing would be sent, and the next use has to count
    if (window.isMainWindow && !canSend()) return

    const now = Date.now()
    const day = utcDayKey()
    if (now - lastReportedAt < ACTIVITY_INTERVAL_MS && day === lastReportedDay) return
    lastReportedAt = now
    lastReportedDay = day
    trackActivity()
  }

  // Not focus: windows restored at login get it without the user doing anything
  const eventNames = ['pointerdown', 'keydown']
  eventNames.forEach(eventName => window.addEventListener(eventName, report, true))

  return () => {
    eventNames.forEach(eventName => window.removeEventListener(eventName, report, true))
  }
}

export function trackWindowOpened(windowType: AnalyticsWindowType): void {
  const names = {
    main: 'App Start',
    // Existing goal names
    history: 'History Separate Window',
    quickpaste: 'Quick Paste Open',
  }
  track(names[windowType], {
    props: { window: windowType },
    isRetried: windowType === 'main',
  })

  // Quick Paste only opens when the user asks for it
  if (windowType === 'quickpaste') {
    trackActivity()
  }
}

/** Pass the route path only: query values could contain user data. */
export function trackPageview(path: string): void {
  trackOnPath('pageview', path, { props: { path } })
}

export function trackSettingsOpened(section: string): void {
  trackDaily('Settings Opened', 'settings', { section })
}

export function trackCollectionCreated(): void {
  track('Collection Created')
}

export function trackClipCreated(): void {
  track('Clip Created')
}

export function trackHistoryCopy(): void {
  trackDaily('History Copy', 'history_copy')
}

export function trackClipCopy(): void {
  trackDaily('Clip Copy', 'clip_copy')
}

export function trackTextCopy(): void {
  trackDaily('Text Copy', 'text_copy')
}

export function trackUpdateAvailable(version?: string): void {
  trackDaily('Update Available', 'update_available', { updateVersion: version })
}

/** The user finished the first-run language choice, so this is a new install. */
export function trackOnboardingCompleted(language?: string): void {
  track('Onboarding Completed', { props: { language } })
}

export function trackTourCompleted(tourName?: string): void {
  track('Tour Completed', { props: { tour: tourName } })
}

/** Tray menu paste or copy, without opening the main window. */
export function trackMenuPasteUsed(): void {
  trackActivity()
  trackDaily('Menu Item Used', 'menu_paste')
}

export function trackClipStarred(): void {
  trackDaily('Clip Starred', 'clip_starred')
}

export function trackHistoryStarred(): void {
  trackDaily('History Starred', 'history_starred')
}

export function trackSearchUsed(): void {
  trackDaily('Search Used', 'search_used')
}
