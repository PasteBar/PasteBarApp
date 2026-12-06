import { DEFAULT_LOCALE } from '~/locales/languges'

import DOMPurify from '~/components/libs/dompurify'
import { IS_APP_STORE } from '~/lib/distribution'

/** README.md in this folder tells how to add one */
export type Announcement = {
  title: string
  /** The text of the button that opens `url` */
  button: string
  url: string
  html: string
  image?: string
  /** Shown instead of `image` when the app is dark */
  imageDark?: string
  /** Short points, shown as labels under the title */
  tags: string[]
}

type Texts = Record<string, () => Promise<string>>

// Each language is loaded only when it is shown
let texts: Texts = import.meta.glob<string>(['./*.md', '!./README.md'], {
  query: '?raw',
  import: 'default',
})
let image = Object.values(
  import.meta.glob<string>('./image.{svg,png,jpg,webp}', {
    query: '?url',
    import: 'default',
    eager: true,
  })
)[0]
let imageDark: string | undefined = Object.values(
  import.meta.glob<string>('./image-dark.{svg,png,jpg,webp}', {
    query: '?url',
    import: 'default',
    eager: true,
  })
)[0]

// Only in development: "true" shows it at each start, "once" as in the installed app
const mode = import.meta.env.DEV ? import.meta.env.VITE_SHOW_ANNOUNCEMENT : undefined
export const isAnnouncementForced = mode === 'true'

// The example is not in the app
if (
  import.meta.env.DEV &&
  (localStorage.getItem('exampleAnnouncement') ||
    ((mode === 'true' || mode === 'once') && !(`./${DEFAULT_LOCALE}.md` in texts)))
) {
  texts = {
    './en.md': () => import('./example/en.md?raw').then(module => module.default),
    './de.md': () => import('./example/de.md?raw').then(module => module.default),
  }
  image = import.meta.glob<string>('./example/image.svg', {
    query: '?url',
    import: 'default',
    eager: true,
  })['./example/image.svg']
  imageDark = undefined
}

export const hasAnnouncement = `./${DEFAULT_LOCALE}.md` in texts

/** Text with "name: value" lines between two lines of "---" above it */
function parse(file: string) {
  const [, head = '', body = ''] =
    /^\s*---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(file) ?? []
  const fields = Object.fromEntries(
    head.split(/\r?\n/).map(line => {
      const [name, ...value] = line.split(':')
      return [name.trim(), value.join(':').trim()]
    })
  )
  // "tags: one | two | three"
  const tags = (fields.tags ?? '')
    .split('|')
    .map(tag => tag.trim())
    .filter(Boolean)
  return { title: fields.title, button: fields.button, url: fields.url, tags, body }
}

/**
 * The Mac App Store build does not link to a download outside the App Store: each paragraph with a link to a
 * "download." site is left out (docs/app-store.md)
 */
export function withoutDirectDownloads(text: string) {
  return text
    .split(/(?:\r?\n){2,}/)
    .filter(paragraph => !/(?:\]\(|href=["'])\s*https?:\/\/download\./i.test(paragraph))
    .join('\n\n')
}

async function toHtml(text: string) {
  if (!window.markdown && document.readyState !== 'complete') {
    // Its script is loaded next to the page
    await new Promise(resolve => window.addEventListener('load', resolve, { once: true }))
  }
  const { ready } = window.markdown as {
    ready: Promise<{ parse: (text: string) => string }>
  }
  const markdown = await Promise.race([
    ready,
    // It never fails, also when its file cannot be loaded
    new Promise<never>((_, reject) => setTimeout(reject, 5000, 'Markdown did not start')),
  ])
  return DOMPurify.sanitize(markdown.parse(text), {
    USE_PROFILES: { html: true },
  }) as string
}

/** In the language, or in English when it is not translated */
export async function loadAnnouncement(language: string): Promise<Announcement> {
  const load = texts[`./${language}.md`] ?? texts[`./${DEFAULT_LOCALE}.md`]
  const { title, button, url, tags, body } = parse(await load())
  if (!title || !button || !url) {
    throw new Error('It needs a title, a button and a url')
  }
  const text = IS_APP_STORE ? withoutDirectDownloads(body) : body
  return { title, button, url, tags, html: await toHtml(text), image, imageDark }
}
