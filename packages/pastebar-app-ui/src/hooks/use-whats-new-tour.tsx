import { useEffect, useState } from 'react'
import {
  openOnBoardingTourName,
  settingsStoreAtom,
  WHATS_NEW_NOT_OFFERED,
  WHATS_NEW_TOUR,
} from '~/store'
import { useAtomValue } from 'jotai'
import { useTranslation } from 'react-i18next'

import { useToast } from '~/components/ui/use-toast'
import { Button, Flex } from '~/components/ui'

// Components, because the language can be loaded after the question is shown

function OfferTitle() {
  const { t } = useTranslation()
  return <>{t("What's New in PasteBar", { ns: 'help' })} 🎉</>
}

function Offer({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const { appToursSkippedList, setAppToursSkippedList } = useAtomValue(settingsStoreAtom)

  return (
    <>
      {t('WhatsNewTourDescription', { ns: 'help' })}
      <Flex className="justify-between">
        <Button
          className="bg-blue-500 dark:bg-blue-700 dark:hover:bg-blue-800 hover:bg-blue-600 px-4 mt-3 text-white"
          onClick={() => {
            onClose()
            openOnBoardingTourName.value = WHATS_NEW_TOUR
          }}
        >
          {t('Start Tour', { ns: 'help' })}
        </Button>
        <Flex className="gap-3">
          <Button
            variant="light"
            className="text-gray-800 px-4 mt-3 dark:bg-slate-800 dark:text-gray-400 hover:dark:text-gray-300"
            onClick={onClose}
          >
            {t('Later', { ns: 'help' })}
          </Button>
          <Button
            variant="outline"
            className="text-gray-800 px-4 mt-3"
            onClick={() => {
              onClose()
              setAppToursSkippedList([...appToursSkippedList, WHATS_NEW_TOUR])
            }}
          >
            {t('Skip Tour', { ns: 'help' })}
          </Button>
        </Flex>
      </Flex>
    </>
  )
}

// The browser keeps this until PasteBar is closed, also when the page is loaded again
const ANSWERED_KEY = 'isWhatsNewTourAnswered'

let offers = 0

/**
 * Offers the tour of the new features after an update, once after each start until it is taken or
 * skipped. `canShow`: nothing that comes first is open, such as the announcement.
 * Returns whether it is offered in this session (then the welcome tour waits for the next one), and
 * whether it is not answered yet (then the announcement waits).
 */
export function useWhatsNewTour(canShow: boolean) {
  const { isAppReady, isFirstRun, isNotTourCompletedOrSkipped } =
    useAtomValue(settingsStoreAtom)
  const { toast } = useToast()
  // Taken, skipped, or put off with Later or the X in this session
  const [isAnswered, setIsAnswered] = useState(
    () => sessionStorage.getItem(ANSWERED_KEY) !== null
  )

  // For somebody who starts with this version, nothing is new
  const isDue =
    isAppReady &&
    window.isMainWindow &&
    !isFirstRun &&
    isNotTourCompletedOrSkipped(WHATS_NEW_TOUR) &&
    isNotTourCompletedOrSkipped(WHATS_NEW_NOT_OFFERED)
  const tourName = openOnBoardingTourName.value

  useEffect(() => {
    // Somebody who takes a tour from the menu is not asked after it
    if (isDue && tourName) {
      sessionStorage.setItem(ANSWERED_KEY, 'true')
      setIsAnswered(true)
    }
  }, [isDue, tourName])

  useEffect(() => {
    if (!isDue || !canShow || sessionStorage.getItem(ANSWERED_KEY)) return

    let isWithdrawn = false
    const answer = () => {
      if (!isWithdrawn) {
        sessionStorage.setItem(ANSWERED_KEY, 'true')
        setIsAnswered(true)
      }
    }
    // Another id each time: one that is closed by a lock is removed later, and not the next one with it
    const offer = toast({
      id: `whats-new-tour-${++offers}`,
      title: <OfferTitle />,
      duration: Infinity,
      description: <Offer onClose={() => offer.dismiss()} />,
      // With a button or the X
      onDismiss: answer,
      // Gone because another message came (such as a hotkey that does not work): as Later
      onPushedOut: answer,
    })
    return () => {
      isWithdrawn = true
      offer.dismiss()
    }
  }, [isDue, canShow])

  return {
    /** Offered in this session: the welcome tour waits for the next one */
    isOffered: isDue || sessionStorage.getItem(ANSWERED_KEY) !== null,
    /** Not answered yet: the announcement waits */
    isPending: isDue && !isAnswered,
  }
}
