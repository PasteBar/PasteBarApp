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
import { Box } from '~/components/ui'

import { loadDemoData, type DemoData } from './whats-new/demo-data'
import { getIntroScreens } from './whats-new/intro-screens'
import { useIntroKeys } from './whats-new/use-intro-keys'
import WhatsNewIntro, { type IntroScreen } from './whats-new/WhatsNewIntro'
import WhatsNewFixes from './WhatsNewFixes'

const HOME = '/history'
const STYLES = '/assets/styles/boarding.css'
/** How long an element may take to be there */
const MAX_WAIT = 3000
/**
 * How long the step waits for it to stop moving. Not longer: the step could not be left in that time,
 * and the frame follows the element anyway.
 */
const MAX_SETTLE = 500
/** How long the page is scrolled again when the element moves after its step is shown */
const FOLLOW_TIME = 2500

const loadStyles = () =>
  new Promise<HTMLLinkElement>(resolve => {
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = STYLES
    link.onload = link.onerror = () => resolve(link)
    document.head.appendChild(link)
  })

/** A step given as `#id` is looked up by its id, any other by its selector */
function query(selector: string) {
  return /^#[\w-]+$/.test(selector)
    ? document.getElementById(selector.slice(1))
    : document.querySelector(selector)
}

/** Waits until the element is there and does not move any more. Some cards get their content later. */
async function findElement(selector: string) {
  const started = Date.now()
  let seenAt: number | undefined
  let lastTop: number | undefined
  while (Date.now() - started < MAX_WAIT) {
    const element = query(selector)
    const top = element?.getBoundingClientRect().top
    if (element && seenAt === undefined) seenAt = Date.now()
    if (element && (top === lastTop || Date.now() - seenAt! >= MAX_SETTLE)) return element
    lastTop = top
    await new Promise(resolve => setTimeout(resolve, 80))
  }
  return query(selector)
}

/** Where the element is in its scrolled page, so that scrolling by the user does not count */
function placeInPage(element: Element) {
  const page = element.closest('.simplebar-content-wrapper')
  if (!page) return undefined
  return (
    element.getBoundingClientRect().top -
    page.getBoundingClientRect().top +
    page.scrollTop
  )
}

/**
 * The first screens: Quick Clip Paste, and Quick Paste while it has no hotkey, each with a demo and its hotkey.
 * Without the hotkeys, Quick Clip Paste only.
 */
/**
 * The new features: first screens with demos, then the steps in the main window and on the pages of the settings,
 * and a list of fixes
 */
export default function WhatsNewTour() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const { toast } = useToast()
  const {
    appToursCompletedList,
    appToursSkippedList,
    setAppToursCompletedList,
    setAppToursSkippedList,
    isNotTourCompletedOrSkipped,
    isSavedClipsPanelVisibleOnly,
    isHistoryPanelVisibleOnly,
    isHistoryEnabled,
  } = useAtomValue(settingsStoreAtom)
  const { isSplitPanelView, isWindows } = useAtomValue(uiStoreAtom)
  // The number of screens, while the last one is open
  const [lastScreen, setLastScreen] = useState<number | null>(null)
  // The first screens, and the one open
  const [intro, setIntro] = useState<{
    screens: IntroScreen[]
    index: number | null
    total: number
  }>({ screens: [], index: null, total: 0 })
  const [demo, setDemo] = useState<DemoData | null>(null)
  const skipRef = useRef(() => {})
  const doneRef = useRef(() => {})
  const previousRef = useRef(() => {})
  const introNextRef = useRef((_index: number) => {})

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
    // The step that is shown last, so that an older one stops following its element
    let turn = 0
    // A step is changing. A page that takes long to open can make the user press again.
    let isMoving = false
    // When the step on the screen appeared (performance.now). A press from before that was for a step
    // the user did not see any more, also when the browser hands it over later.
    let shownAt = 0
    // The first screens, before the steps
    let introCount = 0
    // Back from the first step to the first screens: the steps are put away, the tour goes on
    let isGoingToIntro = false

    const goTo = async ({ element, meta }: BoardingStepDefinition) => {
      const thisTurn = ++turn
      const path = meta?.path ?? HOME
      if (window.location.pathname !== path) navigate(path, { replace: true })
      const found = await findElement(element as string)
      if (!found || isClosed) return
      scrollToSetting(found, 'auto')

      // The cards above it can still get their content and move it. The frame follows it on its own.
      const followStarted = Date.now()
      let lastPlace = placeInPage(found)
      const follow = () => {
        if (isClosed || thisTurn !== turn || Date.now() - followStarted > FOLLOW_TIME)
          return
        const place = placeInPage(found)
        if (
          place !== undefined &&
          lastPlace !== undefined &&
          Math.abs(place - lastPlace) > 1
        ) {
          scrollToSetting(found, 'auto')
        }
        lastPlace = place
        setTimeout(follow, 100)
      }
      setTimeout(follow, 100)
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
        if (isClosed || isGoingToIntro) return
        if (reason !== 'finish') return close(false)
        setLastScreen(introCount + steps.length + 1)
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
      if (!steps.length) return showIntro(introCount - 1)
      await goTo(steps[steps.length - 1])
      if (!isClosed) boarding.start(steps.length - 1)
    }
    const showIntro = (index: number) => setIntro(current => ({ ...current, index }))
    // After the last first screen, the first step
    introNextRef.current = async (index: number) => {
      if (index + 1 < introCount) return showIntro(index + 1)
      setIntro(current => ({ ...current, index: null }))
      if (!steps.length) return setLastScreen(introCount + 1)
      // A key pressed until the first step is there is not for it, as between the steps
      isMoving = true
      await goTo(steps[0])
      if (!isClosed) boarding.start(0)
      setTimeout(() => {
        isMoving = false
      }, 0)
    }

    const start = async () => {
      if (window.location.pathname !== HOME) navigate(HOME, { replace: true })
      const [link, , , screens, demoData] = await Promise.all([
        loadStyles(),
        // In its own window or hidden, it does not come
        !isSplitPanelView &&
          !isSavedClipsPanelVisibleOnly &&
          findElement('#history-find_tour'),
        // The boards can come after the history: Clips Show is shown on the header of one
        !isHistoryPanelVisibleOnly && findElement('.board-panel-header_tour'),
        getIntroScreens(),
        loadDemoData(i18n.language),
      ])
      styles = link
      if (isClosed) return link.remove()
      introCount = screens.length

      steps = (
        t(WHATS_NEW_TOUR, {
          returnObjects: true,
          defaultValue: [],
          ns: 'tours',
        }) as BoardingStepDefinition[]
      )
        .filter(step => step.meta?.path || query(step.element as string))
        // The options of the capture are not on their page while the history is not captured
        .filter(
          step =>
            isHistoryEnabled ||
            !(step.element as string | undefined)?.includes('isSecretAppListEnabled')
        )
        // Only on Windows: on macOS Quick Paste always hides the windows
        .filter(
          step =>
            isWindows ||
            !(step.element as string | undefined)?.includes('isQuickPasteHidesWindows')
        )
        .map((step, index, { length }) => ({
          ...step,
          onHighlighted: element => {
            // The first screens and the list of fixes count too
            const popover = element.getPopover()?.getPopoverElements()
            if (!popover) return
            popover.popoverFooterCounter.innerText = `${introCount + index + 1}/${
              introCount + length + 1
            }`
            // The first step goes back to the first screens
            if (index === 0 && introCount) {
              popover.popoverPrevBtn.classList.remove('boarding-disabled')
            }
            shownAt = performance.now()
            // It only has an icon
            popover.popoverCloseBtn.setAttribute(
              'aria-label',
              t('Skip Tour', { ns: 'help' })
            )
          },
          onPrevious:
            index === 0 && introCount
              ? () => {
                  // Put away after Boarding is done with this press: a reset now would let it go on to the next
                  // step, as it does at the first step
                  boarding.preventMove()
                  setTimeout(() => {
                    if (isClosed) return
                    isGoingToIntro = true
                    boarding.reset(true)
                    isGoingToIntro = false
                    navigate(HOME, { replace: true })
                    showIntro(introCount - 1)
                  }, 0)
                }
              : undefined,
          prepareElement: (initiator: string) => {
            if (initiator === 'init') return
            boarding.preventMove()
            isMoving = true
            // A spinner on Next, shown by its CSS only when the step takes more than 600 ms
            const nextButton =
              initiator === 'next' ? document.querySelector('.boarding-next-btn') : null
            nextButton?.classList.add('boarding-loading')
            // Drawn before the next page is opened, which can keep the page busy
            new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)))
              // Escape in the meantime
              .then(() => (isClosed ? undefined : goTo(step)))
              .then(() => {
                nextButton?.classList.remove('boarding-loading')
                if (!isClosed) boarding.continue()
                // After continue(), which moves in a timeout of its own
                setTimeout(() => {
                  isMoving = false
                }, 0)
              })
          },
        }))
      if (!steps.length && !introCount) return close(false)

      boarding.defineSteps(steps)
      if (introCount) {
        setDemo(demoData)
        setIntro({ screens, index: 0, total: introCount + steps.length + 1 })
        return
      }
      await goTo(steps[0])
      if (isClosed) return
      boarding.start()
    }
    // While a step changes, Boarding would take another press for the step that is left: on another
    // page its element is gone, and the step it holds is replaced. A page that blocks hands such a
    // press over only after the new step is there, and it skipped that step. So a press that happened
    // before the step on the screen appeared is ignored. Escape still ends the tour.
    // Keys that were pressed while a step changed. Their release is ignored too, also after the step.
    const ignoredKeys = new Set<string>()
    // When each key went down. An arrow held already before the step appeared, as while Next was clicked,
    // is not for it when it is released.
    const downAt = new Map<string, number>()
    const ignoreWhileMoving = (event: Event) => {
      const key = event instanceof KeyboardEvent ? event.key : undefined
      const isRepeat = event instanceof KeyboardEvent && event.repeat
      // A new press: its release may have been missed, for example in another window
      if (event.type === 'keydown' && key && !isRepeat) {
        ignoredKeys.delete(key)
        downAt.set(key, event.timeStamp)
      }
      const wentDownAt = key ? downAt.get(key) : undefined
      if (event.type === 'keyup' && key) downAt.delete(key)
      if (
        event.type === 'keyup' &&
        key?.startsWith('Arrow') &&
        wentDownAt !== undefined &&
        wentDownAt < shownAt
      ) {
        event.preventDefault()
        event.stopImmediatePropagation()
        return
      }
      // The key is still held, or released now
      const isHeld = event.type === 'keydown' && isRepeat && key && ignoredKeys.has(key)
      if (isHeld || (event.type === 'keyup' && key && ignoredKeys.delete(key))) {
        event.preventDefault()
        event.stopImmediatePropagation()
        return
      }
      if (!isMoving && event.timeStamp >= shownAt) return
      const target = event.target instanceof Element ? event.target : null
      const isButton = Boolean(target?.closest('.boarding-next-btn, .boarding-prev-btn'))
      // The keys of Boarding, and Enter
      const keys = ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Enter']
      if (!isButton && !keys.includes(key ?? '')) return
      if (event.type === 'keydown' && key) ignoredKeys.add(key)
      event.preventDefault()
      event.stopImmediatePropagation()
    }
    window.addEventListener('click', ignoreWhileMoving, true)
    window.addEventListener('keydown', ignoreWhileMoving, true)
    window.addEventListener('keyup', ignoreWhileMoving, true)
    start()

    return () => {
      window.removeEventListener('click', ignoreWhileMoving, true)
      window.removeEventListener('keydown', ignoreWhileMoving, true)
      window.removeEventListener('keyup', ignoreWhileMoving, true)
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

  const showPreviousIntro = () =>
    setIntro(current =>
      current.index ? { ...current, index: current.index - 1 } : current
    )

  // The first screens, as the steps. Escape is above.
  useIntroKeys(intro.index !== null, intro.index, {
    onNext: () => {
      if (intro.index !== null) introNextRef.current(intro.index)
    },
    onPrevious: showPreviousIntro,
  })

  if (intro.index !== null) {
    const index = intro.index
    return (
      <WhatsNewIntro
        key={intro.screens[index]}
        screen={intro.screens[index]}
        step={`${index + 1}/${intro.total}`}
        demo={demo}
        onPrevious={index > 0 ? showPreviousIntro : undefined}
        onNext={() => introNextRef.current(index)}
        onSkip={() => skipRef.current()}
      />
    )
  }

  if (lastScreen) {
    return (
      <WhatsNewFixes
        step={`${lastScreen}/${lastScreen}`}
        onPrevious={() => previousRef.current()}
        onDone={() => doneRef.current()}
      />
    )
  }

  return null
}
