import { useEffect, useState } from 'react'
import {
  Announcement,
  hasAnnouncement,
  isAnnouncementForced,
  loadAnnouncement,
} from '~/announcement'
import { isAnnouncementOpen, isAnnouncementRequested, settingsStoreAtom } from '~/store'
import { useAtomValue } from 'jotai'
import { useTranslation } from 'react-i18next'

/**
 * The announcement, once after each update and in a new installation. It was shown in no version or
 * in another one then, so this needs to know nothing about updates.
 * `canShow`: nothing else that comes first is open
 */
export function useAnnouncement(canShow: boolean) {
  const { isAppReady, announcementShownIn, setOption } = useAtomValue(settingsStoreAtom)
  const { i18n } = useTranslation()
  const language = i18n.resolvedLanguage ?? i18n.language
  const [loaded, setLoaded] = useState<Announcement | null>(null)
  // Saved as shown, but still open
  const [isSeen, setIsSeen] = useState(false)
  // Closed, or it could not be loaded. Also when that cannot be saved.
  const [isDone, setIsDone] = useState(false)

  const isRequested = isAnnouncementRequested.value
  const isWaiting =
    isAppReady &&
    window.isMainWindow &&
    hasAnnouncement &&
    (isRequested ||
      (!isDone &&
        (isSeen || isAnnouncementForced || APP_VERSION !== announcementShownIn)))
  const announcement = isWaiting && canShow ? loaded : null
  const isOpen = announcement !== null

  useEffect(() => {
    if (!isWaiting || !canShow) return
    let isCurrent = true
    loadAnnouncement(language).then(
      result => isCurrent && setLoaded(result),
      error => {
        console.error('The announcement could not be loaded', error)
        if (!isCurrent) return
        setIsDone(true)
        // Asked for in Help: nothing to close, so the tours would wait for it
        isAnnouncementRequested.value = false
      }
    )
    return () => {
      isCurrent = false
    }
  }, [isWaiting, canShow, language])

  useEffect(() => {
    isAnnouncementOpen.value = isOpen
    return () => {
      isAnnouncementOpen.value = false
    }
  }, [isOpen])

  useEffect(() => {
    if (!isOpen || isSeen) return
    const save = () => {
      setIsSeen(true)
      setOption('announcementShownIn', APP_VERSION)
    }
    // PasteBar can start without showing its window
    if (document.hasFocus()) return save()
    window.addEventListener('focus', save)
    return () => window.removeEventListener('focus', save)
  }, [isOpen, isSeen])

  return {
    announcement,
    /** It is open, or will be. What comes after it has to wait. */
    isWaiting,
    close: () => {
      setIsDone(true)
      isAnnouncementRequested.value = false
      if (!isSeen) setOption('announcementShownIn', APP_VERSION)
    },
  }
}
