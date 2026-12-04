import { useEffect, useRef, useState } from 'react'
import {
  openOnBoardingTourName,
  settingsStoreAtom,
  uiStoreAtom,
  WHATS_NEW_TOUR,
} from '~/store'
import { useAtomValue } from 'jotai'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'

import { trackTourCompleted } from '~/lib/analytics'
import { scrollToSetting } from '~/lib/find-settings'

import { useToast } from '~/components/ui/use-toast'
import { Boarding } from '~/components/libs/boarding-js/lib'
import { BoardingStepDefinition } from '~/components/libs/boarding-js/lib/types/boarding-types'
import { Box, Button } from '~/components/ui'

import WhatsNewFixes from './WhatsNewFixes'

const HOME = '/history'
const STYLES = '/assets/styles/boarding.css'
const MAX_WAIT = 3000

const loadStyles = () =>
  new Promise<HTMLLinkElement>(resolve => {
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = STYLES
    link.onload = link.onerror = () => resolve(link)
    document.head.appendChild(link)
  })

/** Waits until the element is there and does not move any more. Some cards get their content later. */
async function findElement(selector: string) {
  const started = Date.now()
  let lastTop: number | undefined
  while (Date.now() - started < MAX_WAIT) {
    const element = document.querySelector(selector)
    const top = element?.getBoundingClientRect().top
    if (element && top === lastTop) return element
    lastTop = top
    await new Promise(resolve => setTimeout(resolve, 80))
  }
  return document.querySelector(selector)
}

/** The new features, in the main window and then on the pages of the settings, and a list of fixes */
export default function WhatsNewTour() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { toast } = useToast()
  const {
    appToursCompletedList,
    appToursSkippedList,
    setAppToursCompletedList,
    setAppToursSkippedList,
    isNotTourCompletedOrSkipped,
    isSavedClipsPanelVisibleOnly,
  } = useAtomValue(settingsStoreAtom)
  const { isSplitPanelView } = useAtomValue(uiStoreAtom)
  // Where the button is at the current step, which it must not cover. null: not started yet
  const [buttonClass, setButtonClass] = useState<string | null>(null)
  // The number of screens, while the last one is open
  const [lastScreen, setLastScreen] = useState<number | null>(null)
  const skipRef = useRef(() => {})
  const doneRef = useRef(() => {})
  const previousRef = useRef(() => {})

  const end = (isFinished: boolean) => {
    openOnBoardingTourName.value = null
    if (isFinished) {
      setAppToursCompletedList([
        ...appToursCompletedList.filter(tour => tour !== WHATS_NEW_TOUR),
        WHATS_NEW_TOUR,
      ])
      trackTourCompleted(WHATS_NEW_TOUR)
    } else if (isNotTourCompletedOrSkipped(WHATS_NEW_TOUR)) {
      setAppToursSkippedList([...appToursSkippedList, WHATS_NEW_TOUR])
    }
    toast({
      id: 'whats-new-tour-ended',
      title: isFinished ? (
        <Box className="text-green-600 dark:text-green-500">
          {t('Tour Completed', { ns: 'help' })}
        </Box>
      ) : (
        <Box className="text-yellow-600 dark:text-yellow-500">
          {t('Tour Skipped', { ns: 'help' })}
        </Box>
      ),
      duration: 6000,
      description: t('WhatsNewTourEnded', { ns: 'help' }),
    })
  }

  useEffect(() => {
    let isClosed = false
    let styles: HTMLLinkElement | undefined
    let steps: BoardingStepDefinition[] = []

    const goTo = async ({ element, meta }: BoardingStepDefinition) => {
      const path = meta?.path ?? HOME
      if (window.location.pathname !== path) navigate(path, { replace: true })
      const found = await findElement(element as string)
      if (found && !isClosed) scrollToSetting(found, 'auto')
    }

    const boarding = new Boarding({
      animate: true,
      opacity: 0.65,
      padding: 8,
      allowClose: false,
      scrollIntoViewOptions: 'no-scroll',
      // The list of fixes comes after the last step
      doneBtnText: t('Next', { ns: 'help' }),
      closeBtnText: 'x',
      nextBtnText: t('Next', { ns: 'help' }),
      prevBtnText: t('Previous', { ns: 'help' }),
      showButtons: true,
      keyboardControl: true,
      onReset: (_element, reason) => {
        if (isClosed) return
        if (reason !== 'finish') return close(false)
        setButtonClass(null)
        setLastScreen(steps.length + 1)
        navigate(HOME, { replace: true })
      },
    })

    const close = (isFinished: boolean) => {
      if (isClosed) return
      isClosed = true
      navigate(HOME, { replace: true })
      end(isFinished)
    }
    // Also while it is still starting
    skipRef.current = () => close(false)
    doneRef.current = () => close(true)
    previousRef.current = async () => {
      setLastScreen(null)
      await goTo(steps[steps.length - 1])
      if (!isClosed) boarding.start(steps.length - 1)
    }

    const start = async () => {
      if (window.location.pathname !== HOME) navigate(HOME, { replace: true })
      const [link] = await Promise.all([
        loadStyles(),
        // In its own window or hidden, it does not come
        !isSplitPanelView &&
          !isSavedClipsPanelVisibleOnly &&
          findElement('#history-find_tour'),
      ])
      styles = link
      if (isClosed) return link.remove()

      steps = (
        t(WHATS_NEW_TOUR, {
          returnObjects: true,
          defaultValue: [],
          ns: 'tours',
        }) as BoardingStepDefinition[]
      )
        .filter(step => step.meta?.path || document.querySelector(step.element as string))
        .map((step, index, { length }) => ({
          ...step,
          onHighlighted: element => {
            setButtonClass(step.meta?.closeTourCssPosition ?? '')
            // The list of fixes counts too
            const counter = element.getPopover()?.getPopoverElements()
              ?.popoverFooterCounter
            if (counter) counter.innerText = `${index + 1}/${length + 1}`
          },
          prepareElement: (initiator: string) => {
            if (initiator === 'init') return
            boarding.preventMove()
            goTo(step).then(() => {
              if (!isClosed) boarding.continue()
            })
          },
        }))
      if (!steps.length) return close(false)

      await goTo(steps[0])
      if (isClosed) return
      boarding.defineSteps(steps)
      boarding.start()
    }
    start()

    return () => {
      isClosed = true
      boarding.reset(true)
      styles?.remove()
    }
  }, [])

  useEffect(() => {
    const skip = (event: KeyboardEvent) => {
      if (event.key === 'Escape') (lastScreen ? doneRef : skipRef).current()
    }
    // When it is released, as in the steps. They would take the same press again.
    const goBack = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft' && lastScreen) previousRef.current()
    }
    window.addEventListener('keydown', skip)
    window.addEventListener('keyup', goBack)
    return () => {
      window.removeEventListener('keydown', skip)
      window.removeEventListener('keyup', goBack)
    }
  }, [lastScreen])

  if (lastScreen) {
    return (
      <WhatsNewFixes
        step={`${lastScreen}/${lastScreen}`}
        onPrevious={() => previousRef.current()}
        onDone={() => doneRef.current()}
      />
    )
  }

  return buttonClass !== null ? (
    <Button
      className={`boarding-highlighted-element fixed bottom-4 z-[10001] ${buttonClass}`}
      onClick={() => skipRef.current()}
    >
      {t('Skip Tour', { ns: 'help' })}
    </Button>
  ) : null
}
