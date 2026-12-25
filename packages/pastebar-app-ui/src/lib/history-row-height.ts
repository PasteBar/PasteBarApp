import type { CSSProperties } from 'react'

import type { ClipboardHistoryItem } from '~/types/history'

// Of the rows in ClipboardHistoryRow: the space around the content, one line, and the time above a row
const ROW_SPACE = 12
const LINE_HEIGHT = 20
const TIME_HEIGHT = 26
const IMAGE_SPACE = 26
const ROW_SIDES = 38
// max-h-56 and min-h-10 of the images
const IMAGE_MAX_HEIGHT = 224
const IMAGE_MIN_HEIGHT = 40
const THUMBNAIL_SIZE = 400

/** The size of the preview of a copied image, known before the image is loaded */
function getPreviewSize(imageWidth?: number | null, imageHeight?: number | null) {
  if (!imageWidth || !imageHeight) {
    return null
  }
  // The same as resize_image_if_necessary in history_service.rs
  const scale =
    imageWidth > THUMBNAIL_SIZE
      ? Math.min(THUMBNAIL_SIZE / imageWidth, THUMBNAIL_SIZE / imageHeight)
      : 1
  const height = Math.max(
    IMAGE_MIN_HEIGHT,
    Math.min(IMAGE_MAX_HEIGHT, imageHeight * scale)
  )
  const ratio = imageWidth / imageHeight
  return { width: height * ratio, ratio }
}

/** Keeps the place of an image free until it is loaded, so that its row does not grow then */
export function getImagePreviewStyle(
  imageWidth?: number | null,
  imageHeight?: number | null
): CSSProperties | undefined {
  const size = getPreviewSize(imageWidth, imageHeight)
  return size
    ? {
        width: `min(100%, ${size.width}px)`,
        height: 'auto',
        aspectRatio: String(size.ratio),
      }
    : undefined
}

function countLines(value: string, limit: number) {
  let lines = 1
  for (
    let at = value.indexOf('\n');
    at !== -1 && lines < limit;
    at = value.indexOf('\n', at + 1)
  ) {
    lines++
  }
  return lines
}

/** About how high a row will be. Only until it is shown and measured. */
export function estimateHistoryRowHeight(
  item: ClipboardHistoryItem,
  {
    listWidth,
    previewLineLimit,
    isTimeShown,
  }: { listWidth: number; previewLineLimit?: number | null; isTimeShown: boolean }
): number {
  const time = isTimeShown ? TIME_HEIGHT : 0
  const contentWidth = Math.max(100, listWidth - ROW_SIDES)

  if (!item.isMasked) {
    if (item.isImage && !item.isLink && !item.isImageData && item.imageDataUrl) {
      const size = getPreviewSize(item.imageWidth, item.imageHeight)
      const height = size
        ? Math.max(IMAGE_MIN_HEIGHT, Math.min(contentWidth, size.width) / size.ratio)
        : IMAGE_MAX_HEIGHT
      return Math.round(time + IMAGE_SPACE + height)
    }
    if (item.isImageData || (item.isLink && item.isImage)) {
      return time + IMAGE_SPACE + IMAGE_MAX_HEIGHT + LINE_HEIGHT
    }
    if (item.isLink && item.isVideo) {
      return Math.round(time + ROW_SPACE + LINE_HEIGHT + (contentWidth * 9) / 16)
    }
  }

  const text = previewLineLimit ? item.value : item.valuePreview
  // Without a limit, the preview is cut after 160 characters, whatever number of lines that is
  const lines = countLines(text ?? '', previewLineLimit || Infinity)
  const hasCard =
    item.isLink &&
    !item.isMasked &&
    item.linkMetadata?.linkTitle &&
    item.linkMetadata?.linkDomain
  const card = hasCard ? (item.linkMetadata?.linkDescription ? 127 : 71) : 0

  return time + ROW_SPACE + lines * LINE_HEIGHT + card
}
