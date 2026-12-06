/**
 * The Mac App Store build (`VITE_APP_STORE=true` from scripts/app-store.sh, see docs/app-store.md). The App
 * Store updates it, and its data stays in the app's own container. False in every other build.
 */
export const IS_APP_STORE = import.meta.env.VITE_APP_STORE === 'true'
