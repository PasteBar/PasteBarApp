import { useEffect, useState } from 'react'
import { Announcement, announcementTitle, loadAnnouncement } from '~/announcement'
import { isAnnouncementOpen, settingsStoreAtom } from '~/store'
import { useAtomValue } from 'jotai'
import { useTranslation } from 'react-i18next'

/**
 * The announcement in this version, until the user has answered it. An update brings a new one, and
 * a new installation has answered none, so this needs to know nothing about updates.
 * `canShow`: nothing else that comes first is open
 */
export function useAnnouncement(canShow: boolean) {
  const { isAppReady, shownAnnouncement, setOption } = useAtomValue(settingsStoreAtom)
  const { i18n } = useTranslation()
  const language = i18n.resolvedLanguage ?? i18n.language
  const [loaded, setLoaded] = useState<Announcement | null>(null)
  const [isFailed, setIsFailed] = useState(false)

  const isWaiting =
    isAppReady &&
    window.isMainWindow &&
    !isFailed &&
    announcementTitle !== undefined &&
    announcementTitle !== shownAnnouncement
  const announcement = isWaiting && canShow ? loaded : null
  const isOpen = announcement !== null

  useEffect(() => {
    if (!isWaiting || !canShow) return
    let isCurrent = true
    loadAnnouncement(language).then(
      result => isCurrent && setLoaded(result),
      error => {
        console.error('The announcement could not be loaded', error)
        if (isCurrent) setIsFailed(true)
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
      if (announcementTitle) setOption('shownAnnouncement', announcementTitle)
    },
  }
}
