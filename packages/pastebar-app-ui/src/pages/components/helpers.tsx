import { useEffect } from 'react'
import { UniqueIdentifier } from '@dnd-kit/core'
import { TooltipPortal } from '@radix-ui/react-tooltip'
import { openUrl } from '@tauri-apps/plugin-opener'
import { Ban } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { ensureUrlPrefix, escapeRegExp } from '~/lib/utils'

import { Tooltip, TooltipContent, TooltipTrigger } from '~/components/ui/tooltip'
import PreviewLinkCard from '~/components/atoms/link-card/preview-link-card'
import { Box } from '~/components/ui'

import { useSignal } from '~/hooks/use-signal'

export function highlightMatchedText(
  text: string | null | undefined,
  searchTerm: string
) {
  if (!text) {
    return ''
  }

  const parts = text.split(new RegExp(`(${escapeRegExp(searchTerm)})`, 'gi'))
  return (
    <span>
      {parts.map((part, index) =>
        part.toLowerCase() === searchTerm.toLowerCase() ? (
          <span key={index} className="bg-yellow-300 dark:bg-amber-400 dark:text-black">
            {part}
          </span>
        ) : (
          part
        )
      )}
    </span>
  )
}
export function highlightWithPreviewMatchedText(
  text: string | null | undefined,
  searchTerm: string,
  previewLength = 160
) {
  if (!text) {
    return ''
  }

  const regex = new RegExp(`(${escapeRegExp(searchTerm)})`, 'gi')
  const parts = text.split(regex)

  const firstMatchIndex = parts.findIndex(
    part => part.toLowerCase() === searchTerm.toLowerCase()
  )
  let startIndex = 0
  if (firstMatchIndex !== -1) {
    startIndex = Math.max(
      parts.slice(0, firstMatchIndex).join('').length - Math.floor(previewLength / 2),
      0
    )
  }

  while (
    startIndex > 0 &&
    text[startIndex - 1] !== ' ' &&
    text[startIndex - 1] !== '\n'
  ) {
    startIndex--
  }

  const endIndex = Math.min(startIndex + previewLength, text.length)
  const slicedParts = text.slice(startIndex, endIndex).split(regex)

  return (
    <span>
      {slicedParts.map((part, index) =>
        part.toLowerCase() === searchTerm.toLowerCase() ? (
          <span key={index} className="bg-yellow-300 dark:bg-amber-400 dark:text-black">
            {part}
          </span>
        ) : (
          part
        )
      )}
    </span>
  )
}

export function hyperlinkText(value: string | null, links: string[] | string) {
  if (!value || !Array.isArray(links) || !links.length) {
    return value
  }

  const parts = links.reduce(
    (accumulatedParts, link) => {
      const safeLink = link.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&') // Escape special characters
      return accumulatedParts.flatMap(part => {
        if (typeof part === 'string') {
          return part.split(new RegExp(`(${escapeRegExp(safeLink)})`, 'g'))
        }
        return part
      })
    },
    [value]
  )

  return parts.map((part, index) =>
    links.includes(part) ? (
      <span
        key={index}
        data-opens-link
        className="underline cursor-pointer text-blue-700 dark:text-blue-400"
        onClick={() => {
          openUrl(ensureUrlPrefix(part))
        }}
      >
        {part}
      </span>
    ) : (
      part
    )
  )
}

// A component, not a function to call: it has hooks, and the rows show it only in some of their renders (not when an
// item is expanded or found by a search)
export function HyperlinkTextWithPreview({
  value,
  links,
  isPreviewError,
  previewLinkCard,
  historyId,
  itemId,
}: {
  value: string | null
  links: string[] | string
  isPreviewError?: boolean
  previewLinkCard: boolean
  historyId: UniqueIdentifier | null | undefined
  itemId: UniqueIdentifier | null | undefined
}) {
  const { t } = useTranslation()
  // Before the return: the same hooks on every render
  const hidePreview = useSignal<boolean>(false)
  const openLinkIndex = useSignal<number | null>(null)
  // A card that comes while a preview is open removes the tooltip without a close: start closed when it is back
  useEffect(() => {
    if (!previewLinkCard) {
      openLinkIndex.value = null
    }
  }, [previewLinkCard])
  if (!value || !Array.isArray(links) || !links.length) {
    return value
  }

  const parts = links.reduce(
    (accumulatedParts, link) => {
      const safeLink = link.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&') // Escape special characters
      return accumulatedParts.flatMap(part => {
        if (typeof part === 'string') {
          return part.split(new RegExp(`(${escapeRegExp(safeLink)})`, 'g'))
        }
        return part
      })
    },
    [value]
  )

  return parts.map((part, index) =>
    links.includes(part) ? (
      previewLinkCard ? (
        <Tooltip
          key={index}
          // Closed when the preview is hidden after Add Link Card. The next hover opens it again, for a retry when no
          // card was made
          open={openLinkIndex.value === index && !hidePreview.value}
          onOpenChange={isOpen => {
            openLinkIndex.value = isOpen ? index : null
            if (isOpen) {
              hidePreview.value = false
            }
          }}
        >
          <TooltipTrigger asChild>
            <span
              data-opens-link
              className="underline cursor-pointer text-blue-700 dark:text-blue-400"
              onClick={() => {
                openUrl(ensureUrlPrefix(part))
              }}
            >
              {part}
            </span>
          </TooltipTrigger>
          <TooltipPortal>
            {!hidePreview.value && (
              <TooltipContent className="px-0 py-0 duration-300" align="start">
                {isPreviewError ? (
                  <Box className="px-3 py-3 dark:bg-gray-800 border-slate-100 dark:border-slate-900/20 border-transparent rounded-md">
                    <h3 className="text-red-500 flex-nowrap dark:text-red-600 font-semibold justify-center flex items-center">
                      <Ban size={20} className="mr-2" />
                      {t('Errors:::Error loading link', { ns: 'common' })}
                    </h3>
                  </Box>
                ) : (
                  <PreviewLinkCard
                    onHide={() => {
                      setTimeout(() => {
                        hidePreview.value = true
                      }, 300)
                    }}
                    generateLinkUrl={part}
                    itemId={itemId}
                    historyId={historyId}
                  />
                )}
              </TooltipContent>
            )}
          </TooltipPortal>
        </Tooltip>
      ) : (
        <span
          key={index}
          data-opens-link
          className="underline cursor-pointer text-blue-700 dark:text-blue-400"
          onClick={() => {
            openUrl(ensureUrlPrefix(part))
          }}
        >
          {part}
        </span>
      )
    ) : (
      part
    )
  )
}
