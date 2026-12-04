import { useEffect, useState } from 'react'
import {
  Announcement,
  hasAnnouncement,
  isAnnouncementForced,
  loadAnnouncement,
} from '~/announcement'
import { isAnnouncementOpen, settingsStoreAtom } from '~/store'
import { useAtomValue } from 'jotai'
import { useTranslation } from 'react-i18next'

/**
 * The announcement, once after each update and in a new installation. The user has answered it in no
 * version or in another one then, so this needs to know nothing about updates.
 * `canShow`: nothing else that comes first is open
 */
export function useAnnouncement(canShow: boolean) {
  const { isAppReady, announcementAnsweredIn, setOption } =
    useAtomValue(settingsStoreAtom)
  const { i18n } = useTranslation()
  const language = i18n.resolvedLanguage ?? i18n.language
  const [loaded, setLoaded] = useState<Announcement | null>(null)
  // Answered, or it could not be loaded. Also when that cannot be saved.
  const [isDone, setIsDone] = useState(false)

  const isWaiting =
    isAppReady &&
    window.isMainWindow &&
    !isDone &&
    hasAnnouncement &&
    (isAnnouncementForced || APP_VERSION !== announcementAnsweredIn)
  const announcement = isWaiting && canShow ? loaded : null
  const isOpen = announcement !== null

  useEffect(() => {
    if (!isWaiting || !canShow) return
    let isCurrent = true
    loadAnnouncement(language).then(
      result => isCurrent && setLoaded(result),
      error => {
        console.error('The announcement could not be loaded', error)
        if (isCurrent) setIsDone(true)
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

  return {
    announcement,
    /** It is open, or will be. What comes after it has to wait. */
    isWaiting,
    close: () => {
      setIsDone(true)
      setOption('announcementAnsweredIn', APP_VERSION)
    },
  }
}
