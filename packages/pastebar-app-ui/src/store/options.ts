/**
 * Options that change nothing until somebody turns them on. Only `isBottomBarHidden` is on.
 *
 * This is the only place with their defaults. The main, history and Quick Paste windows read them
 * here, and changes reach all open windows at once. A name must not change, because it is saved in
 * the database, and Rust reads some of them by name.
 */
export const defaultOptions = {
  /** Only history items are deleted without a question */
  deleteConfirmation: 'ask' as 'ask' | 'askSafely' | 'doNotAsk',
  /** Read in Rust, when something is copied */
  isSkipSameTextCopyEnabled: false,
  /** These two are read in Rust, after each copy and at the start */
  isHistoryLimitEnabled: false,
  historyLimit: 1000,
  /** Only in the Quick Paste window */
  isQuickPastePlainLinks: false,
  /** The card "Compact Window". `isSmallWindowAllowed` is read in Rust. */
  isHistoryTimeHidden: false,
  isMoreLinesOnRight: false,
  isTitleBarHidden: false,
  isEscapeHidesWindow: false,
  isSmallWindowAllowed: false,
  /** The bar below the history is shown when the mouse is at the bottom */
  isBottomBarHidden: true,
  /** The search above the history is shown when the mouse is at the top */
  isHistorySearchHidden: false,
  /** These three are read in Rust, when a clip is copied */
  isDatePlaceholdersEnabled: false,
  datePlaceholderFormat: 'YYYY-MM-DD',
  timePlaceholderFormat: 'HH:mm',
  /** The version of PasteBar that last showed the announcement. See src/announcement */
  announcementShownIn: '',
}

export type Options = typeof defaultOptions
export type OptionName = keyof Options

export const isOptionName = (name: string): name is OptionName => name in defaultOptions

type SavedSettings = Record<
  string,
  | {
      valueBool?: boolean | null
      valueText?: string | null
      valueInt?: number | null
    }
  | undefined
>

/** The options as they are saved, and the default for those that are not */
export function readOptions(settings: SavedSettings): Options {
  return Object.fromEntries(
    Object.entries(defaultOptions).map(([name, value]) => {
      const saved = settings[name]
      const savedValue =
        typeof value === 'boolean'
          ? saved?.valueBool
          : typeof value === 'number'
            ? saved?.valueInt
            : saved?.valueText
      return [name, savedValue ?? value]
    })
  ) as Options
}
