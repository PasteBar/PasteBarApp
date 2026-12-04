import { DEFAULT_LOCALE } from '~/locales/languges'

import DOMPurify from '~/components/libs/dompurify'

/** README.md in this folder tells how to add one */
export type Announcement = {
  title: string
  /** The text of the button that opens `url` */
  button: string
  url: string
  html: string
  image?: string
}

type Texts = Record<string, () => Promise<string>>

// Each language is loaded only when it is shown, but English at once: it tells which one this is
let english: string | undefined = import.meta.glob<string>('./en.md', {
  query: '?raw',
  import: 'default',
  eager: true,
})['./en.md']
let texts: Texts = import.meta.glob<string>(['./*.md', '!./README.md', '!./en.md'], {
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

// The example is not in the app
if (import.meta.env.DEV && localStorage.getItem('exampleAnnouncement')) {
  english = import.meta.glob<string>('./example/en.md', {
    query: '?raw',
    import: 'default',
    eager: true,
  })['./example/en.md']
  texts = {
    './de.md': () => import('./example/de.md?raw').then(module => module.default),
  }
  image = import.meta.glob<string>('./example/image.svg', {
    query: '?url',
    import: 'default',
    eager: true,
  })['./example/image.svg']
}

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
  return { title: fields.title, button: fields.button, url: fields.url, body }
}

/**
 * Its English title, by which PasteBar remembers that the user has answered it. Undefined when there
 * is no announcement.
 */
export const announcementTitle: string | undefined = english && parse(english).title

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
  const load = language !== DEFAULT_LOCALE && texts[`./${language}.md`]
  const { title, button, url, body } = parse(load ? await load() : english ?? '')
  if (!title || !button || !url) {
    throw new Error('It needs a title, a button and a url')
  }
  return { title, button, url, html: await toHtml(body), image }
}
