/**
 * Options that change nothing until somebody turns them on. Only `isBottomBarHidden` and
 * `isQuickClipPasteKeyHelpShown` are on.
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
  /** The line of keys at the bottom of the Quick Clip Paste window. Its X turns it off */
  isQuickClipPasteKeyHelpShown: true,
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
  /** These three are read in Rust, when something is copied: a copy from one of these apps, or one that a
   * password manager marks as concealed, is saved as Secret */
  isSecretAppListEnabled: false,
  historySecretAppList: '',
  isConcealedCopySecret: false,
  /** A paste from the main or history window hides PasteBar and pastes into the app that was in front */
  isPasteHidesPasteBar: false,
  /** Windows: Quick Paste and Quick Clip Paste hide the main and the history window while they are open, as on
   * macOS. Read in Rust */
  isQuickPasteHidesWindows: false,
  /** The left border of a new clip, 0 to 5 pixels, as in the color menu of a clip. 2 as before there was an option */
  newClipBorderWidth: 2,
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
