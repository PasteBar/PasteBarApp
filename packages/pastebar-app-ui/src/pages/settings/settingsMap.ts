import { LANGUAGES } from '~/locales/languges'

import { TEXT_TRANSFORMS, TRANSFORM_CATEGORIES } from '~/lib/text-transforms'

/** Namespace and key of a text */
type TextKey = [ns: string, key: string]

type SwitchedBy = 'isHistoryEnabled' | 'isHistoryDetectLanguageEnabled'

export interface Setting {
  title: TextKey
  /** `data-setting` of its card or row on the page. The key of the title, if not given */
  id?: string
  /** Its description and what else is on its card */
  texts?: TextKey[]
  /** Other English words that people may look for */
  words?: string
  /** `id` of the card, for a row in a card */
  card?: string
  /** It is only on the page while these are on, from the first to the last */
  needs?: SwitchedBy[]
  system?: 'windows' | 'macos'
  /** Not in the Mac App Store build */
  notInAppStore?: true
}

/** The settings that show or hide others */
export const SWITCHES: Record<SwitchedBy, TextKey> = {
  isHistoryEnabled: ['settings', 'Capture History'],
  isHistoryDetectLanguageEnabled: ['settings', 'Programming Language Detection'],
}

export const getSettingId = ({ id, title }: Setting) => id ?? title[1]

const history = (settings: Setting[]): Setting[] =>
  settings.map(setting => ({ needs: ['isHistoryEnabled'], ...setting }))

const inCard = (card: string, settings: Setting[]): Setting[] =>
  settings.map(setting => ({ card, ...setting }))

/**
 * All settings, in the order of the pages, for "Find settings". `tests/ui/find-run.cjs` fails when
 * a card on a page is missing here, or an entry is not on its page.
 */
export const SETTINGS_PAGES: { path: string; title: TextKey; settings: Setting[] }[] = [
  {
    path: 'history',
    title: ['settings', 'Clipboard History Settings'],
    settings: [
      {
        title: ['settings', 'Capture History'],
        texts: [['settings', 'Enable history capture']],
        words: 'pause stop record monitor clipboard',
      },
      ...history([
        {
          title: ['settings', 'Capture History Text Length Limits'],
          texts: [
            [
              'settings',
              'This option lets you customize the minimum and maximum length of text that can be captured in the clipboard history. Setting either value to 0 makes that limit unlimited.',
            ],
          ],
          words: 'size characters long',
        },
        {
          title: ['settings2', 'History Item Preview Max Lines'],
          texts: [
            [
              'settings2',
              'Set the maximum number of lines to display in the preview of a history item',
            ],
          ],
          words: 'height',
        },
        {
          title: ['settings', 'Auto-Update on Capture'],
          texts: [['settings', 'Enable auto update on capture']],
          words: 'refresh',
        },
        {
          title: ['settings', 'Auto-Trim Spaces on Capture'],
          texts: [['settings', 'Enable auto trim spaces on history capture']],
          words: 'whitespace',
        },
        {
          title: ['settings', 'Disable Image Capture'],
          texts: [['settings', 'Disable capturing and storing images from clipboard']],
          words: 'pictures screenshots photos',
        },
        {
          title: ['settings', 'Auto-Star on Double Copy'],
          texts: [
            [
              'settings',
              'Add a star to the copied text when you copy it twice within 1 second. This allows you to quickly add copied text or links to your favorites and easily find it in the clipboard history.',
            ],
          ],
          words: 'favourite',
        },
        {
          id: 'isSkipSameTextCopyEnabled',
          title: ['settings2', 'Skip a Second Copy of the Same Text'],
          texts: [
            [
              'settings2',
              'Some apps, such as Joplin, copy a text twice: as plain text, and right after that with Markdown signs. When this is on, the second one is not added to the history.',
            ],
          ],
          words: 'duplicates',
        },
        {
          title: ['settings', 'Auto-Generate Link Card Preview'],
          texts: [
            [
              'settings',
              'Automatically create link card preview in the clipboard history. This allows to quickly view website details without opening or pasting the link.',
            ],
          ],
          words: 'url',
        },
        {
          title: ['settings', 'Auto-Preview Link on Hover'],
          texts: [
            [
              'settings',
              'Create a preview card on link hover in the clipboard history. This allows you to preview the link before opening or pasting it.',
            ],
          ],
          words: 'url website',
        },
        {
          title: ['settings', 'Excluded Apps List'],
          texts: [
            [
              'settings',
              'Applications listed below will not have their copy to clipboard action captured in clipboard history. Case insensitive.',
            ],
          ],
          words: 'ignore block blacklist password manager programs',
        },
        {
          id: 'isSecretAppListEnabled',
          title: ['settings2', 'Secret Apps List'],
          texts: [
            [
              'settings2',
              'Text copied from the applications listed below is saved as Secret, so it is masked in the history and in the menus. Case insensitive.',
            ],
          ],
          words: 'password manager keepass mask hide programs',
        },
        {
          id: 'isConcealedCopySecret',
          title: ['settings2', 'Concealed Copies Are Secret'],
          texts: [
            [
              'settings2',
              'Password managers such as KeePass, KeePassXC, Bitwarden and 1Password mark the passwords they copy as concealed. When this is on, such a copy is saved as Secret, from any app.',
            ],
          ],
          words: 'password manager keepass bitwarden mask hide',
        },
        {
          title: ['settings', 'Stop Words List'],
          texts: [
            [
              'settings',
              'Words or sentences listed below will not be captured in clipboard history if found in the copied text. Case insensitive.',
            ],
          ],
          words: 'ignore exclude block filter',
        },
        {
          title: ['settings', 'Auto Masking Words List'],
          texts: [
            [
              'settings',
              'Sensitive words or sentences listed below will automatically be masked if found in the copied text. Case insensitive.',
            ],
          ],
          words: 'hide secret password privacy',
        },
        {
          title: ['settings', 'Programming Language Detection'],
          texts: [['settings', 'Enable programming language detection']],
          words: 'code syntax highlighting',
        },
        {
          title: ['settings', 'Minimum number of lines to trigger detection'],
          needs: ['isHistoryEnabled', 'isHistoryDetectLanguageEnabled'],
          words: 'code programming language',
        },
        {
          title: ['settings', 'Programming Language Selection'],
          texts: [
            [
              'settings',
              'To ensure the best detection accuracy, please select up to 7 languages. Limiting choices improves precision.',
            ],
          ],
          needs: ['isHistoryEnabled', 'isHistoryDetectLanguageEnabled'],
          words: 'code syntax',
        },
        {
          // Only there when languages are selected
          title: ['settings', 'Prioritize Language Detection'],
          texts: [
            [
              'settings',
              'Drag and drop to prioritize languages for detection. The higher a language is in the list, the higher its detection priority.',
            ],
          ],
          card: 'Programming Language Selection',
          needs: ['isHistoryEnabled', 'isHistoryDetectLanguageEnabled'],
          words: 'order code',
        },
      ]),
      {
        title: ['settings', 'Auto-Clear Settings'],
        texts: [
          [
            'settings',
            'Configure settings to automatically delete clipboard history items after a specified duration.',
          ],
        ],
        words: 'remove old expire days weeks months cleanup',
      },
      {
        id: 'isHistoryLimitEnabled',
        title: ['settings2', 'Maximum Number of History Items'],
        texts: [
          [
            'settings2',
            'Delete the oldest items when the clipboard history has more than this number. Pinned and starred items are only kept if that is turned on below, and then they do not count.',
          ],
        ],
        words: 'limit size count remove old cleanup',
      },
      {
        title: ['settings2', 'Keep Items on Clear'],
        texts: [
          [
            'settings2',
            'Configure which items to preserve when clearing clipboard history (both manual and auto-clear operations).',
          ],
        ],
        words: 'delete',
      },
      ...inCard('Keep Items on Clear', [
        {
          title: ['settings2', 'Keep Pinned Items'],
          texts: [['settings2', 'Preserve pinned items when clearing history']],
        },
        {
          title: ['settings2', 'Keep Starred Items'],
          texts: [['settings2', 'Preserve starred items when clearing history']],
          words: 'favorites',
        },
      ]),
      {
        title: ['specialCopyPaste', 'Special Copy/Paste Operations'],
        texts: [
          [
            'specialCopyPaste',
            'Enable special text transformation options for clipboard history items',
          ],
          ...[...TRANSFORM_CATEGORIES, ...TEXT_TRANSFORMS].map(
            ({ label }): TextKey => ['specialCopyPaste', label]
          ),
        ],
        words: 'convert transform uppercase lowercase',
      },
    ],
  },
  {
    path: 'collections',
    title: ['settings', 'Manage Collections'],
    settings: [
      {
        title: ['collections', 'Add Collection'],
        words: 'new create collections',
      },
      {
        title: ['collections', 'Show collection name on the navbar'],
        texts: [
          [
            'collections',
            'Display full name of selected collection on the navigation bar',
          ],
        ],
        words: 'title bar',
      },
      {
        title: ['collections', 'Protect Collections with PIN'],
        texts: [
          ['collections', 'Choose which collections require PIN entry for access.'],
        ],
        words: 'passcode password lock security',
      },
    ],
  },
  {
    path: 'preferences',
    title: ['settings', 'User Preferences'],
    settings: [
      {
        title: ['settings', 'Application Auto Start'],
        texts: [
          ['settings', 'Enable application auto start on system boot'],
          ['settings', 'Skip auto start prompt on app launch'],
        ],
        words: 'autostart startup login run at start',
      },
      {
        title: ['settings2', 'Usage statistics'],
        texts: [
          [
            'settings2',
            'Help improve PasteBar by sharing which features you use, along with your app version, operating system and an identifier that stays the same for this device. Clipboard contents and search text are never sent. You can turn this off at any time.',
          ],
        ],
        words: 'analytics telemetry tracking privacy',
      },
      {
        title: ['settings2', 'Application Starts with Main Window Hidden'],
        texts: [
          [
            'settings2',
            'Keep the main application window hidden when the app restarts. You can reopen it using the menu bar or taskbar menu, or using global hotkeys.',
          ],
        ],
        words: 'minimized startup tray background',
      },
      {
        title: ['settings2', 'Tray Icon Behavior on Windows'],
        texts: [
          ['settings2', 'Configure how the system tray icon responds to mouse clicks'],
        ],
        system: 'windows',
        words: 'taskbar',
      },
      ...inCard('Tray Icon Behavior on Windows', [
        {
          title: ['settings2', 'Double-click toggles app visibility'],
          texts: [
            [
              'settings2',
              'Double-clicking the tray icon shows or hides the main application window',
            ],
          ],
          system: 'windows',
        },
        {
          title: ['settings2', 'Left-click toggles app visibility'],
          texts: [
            [
              'settings2',
              'Left-clicking the tray icon shows or hides the main application window',
            ],
          ],
          system: 'windows',
        },
        {
          title: ['settings2', 'Disable left-click context menu'],
          texts: [
            [
              'settings2',
              'Prevents the context menu from appearing when left-clicking the tray icon',
            ],
          ],
          system: 'windows',
        },
      ]),
      {
        title: ['settings', 'Custom Application Data Location'],
        texts: [
          [
            'settings',
            'Enable custom data location to store application data in a directory of your choice instead of the default location.',
          ],
        ],
        words: 'database folder path move storage sync dropbox',
        notInAppStore: true,
      },
      {
        title: ['settings', 'Application UI Fonts Scale'],
        texts: [['settings', 'Change the application user interface font size scale']],
        words: 'text bigger smaller larger zoom',
      },
      {
        title: ['settings', 'Application UI Color Theme'],
        texts: [
          ['settings', 'Change the application user interface color theme'],
          ['navbar', 'Theme:::Light'],
          ['navbar', 'Theme:::Dark'],
          ['navbar', 'Theme:::System'],
        ],
        words: 'mode appearance colour black white night',
      },
      {
        title: ['settings', 'Application UI Language'],
        texts: [['settings', 'Change the application user interface language']],
        words: `translation locale ${LANGUAGES.map(({ name }) => name).join(' ')}`,
      },
      {
        title: ['common', 'Swap Panels Layout'],
        texts: [
          [
            'settings',
            'Switch the layout position of panels in Clipboard History and Paste Menu views',
          ],
        ],
        words: 'left right side',
      },
      {
        title: ['settings2', 'Simplified Panel Layout'],
        texts: [
          [
            'settings2',
            'Enable simplified, less boxy layout for a cleaner and more streamlined interface design',
          ],
        ],
        words: 'minimal borders appearance',
      },
      {
        title: ['settings2', 'Panel Visibility'],
        texts: [['settings2', 'Control which panels are visible in the main window']],
        words: 'show hide',
      },
      ...inCard('Panel Visibility', [
        {
          title: ['settings2', 'Show History Panel Only'],
          texts: [['settings2', 'Clipboard history panel visible']],
        },
        {
          title: ['settings2', 'Show Boards and Clips Panel Only'],
          texts: [['settings2', 'Boards, saved clips and menu items panel visible']],
        },
        {
          title: ['settings2', 'Show Both Panels'],
          texts: [['settings2', 'Both clipboard history and saved clips panels visible']],
        },
      ]),
      {
        title: ['settings2', 'Board Sizes Reset'],
        texts: [
          [
            'settings2',
            'Set the pinned board and the boards in all tabs back to their default sizes',
          ],
          ['settings2', 'Reset Board Sizes to Default'],
        ],
        words: 'reset resize height width layout default',
      },
      {
        id: 'isBottomBarHidden',
        title: ['settings2', 'Hide the bar below the clipboard history'],
        texts: [
          [
            'settings2',
            'Move the mouse to the bottom of the history to show it. It also comes back while you drag or select items.',
          ],
        ],
        words: 'bottom footer tabs compact',
      },
      {
        id: 'isHistorySearchHidden',
        title: ['settings2', 'Hide the search above the clipboard history'],
        texts: [
          [
            'settings2',
            'Move the mouse to the top of the history to show it. It stays while you search, and is hidden again when the search is empty.',
          ],
        ],
        words: 'find top filter compact',
      },
      {
        title: ['settings2', 'Compact Window'],
        texts: [['settings2', 'Saves space in the window']],
        words: 'small minimal',
      },
      ...inCard('Compact Window', [
        {
          id: 'isHistoryTimeHidden',
          title: ['settings2', 'Hide the times between history items'],
          words: 'date ago',
        },
        {
          id: 'isMoreLinesOnRight',
          title: ['settings2', 'Show the number of hidden lines on the right'],
          texts: [['settings2', 'So that it does not cover the start of the last line']],
          words: 'more',
        },
        {
          id: 'isTitleBarHidden',
          title: ['settings2', 'Hide the title bar'],
          texts: [
            [
              'settings2',
              'Move the mouse to the top edge of the window to show it. Drag an empty place, such as between the panels, to move the window.',
            ],
          ],
          words: 'header navbar navigation',
        },
        {
          id: 'isEscapeHidesWindow',
          title: ['settings2', 'Hide the window with Escape'],
          texts: [['settings2', 'Open menus, searches and selections are closed first']],
          words: 'esc key close',
        },
        {
          id: 'isSmallWindowAllowed',
          title: ['settings2', 'Allow a smaller window'],
          texts: [
            [
              'settings2',
              'Down to 300 × 400, when only the clipboard history panel is shown',
            ],
          ],
          words: 'minimum size resize',
        },
      ]),
      {
        title: ['settings2', 'Show navbar elements on hover only'],
        texts: [
          [
            'settings2',
            'Display navbar items only when the mouse hovers over the navigation bar to minimize visible UI elements',
          ],
        ],
        words: 'title bar header hide menu',
      },
      {
        title: ['settings2', 'Hide collections menu on the navbar'],
        texts: [['settings2', 'Hide collections menu dropdown on the navigation bar']],
        words: 'title bar header',
      },
      {
        title: ['settings2', 'Copy only from menu items'],
        texts: [
          [
            'settings2',
            'When enabled, clicking menu items will only copy content to clipboard instead of auto-pasting. This gives you more control over when and where content is pasted.',
          ],
        ],
        words: 'tray autopaste',
      },
      {
        title: ['settings2', 'Single Click Copy/Paste'],
        texts: [
          [
            'settings2',
            'Enable single-click to copy/paste clipboard history items and saved clips instead of requiring double-click.',
          ],
        ],
        words: 'mouse',
      },
      {
        id: 'isPasteHidesPasteBar',
        title: ['settings2', 'Paste Into the App Before PasteBar'],
        texts: [
          [
            'settings2',
            'A paste from the main window or the history window hides PasteBar and pastes at once into the app that was in front of it, as Quick Paste does, without the paste delay. A paste with its own delay, and the paste of several selected items, work as before.',
          ],
        ],
        words: 'paste previous app focus hide close quick paste',
      },
      {
        id: 'isQuickPasteHidesWindows',
        title: ['settings2', 'Hide PasteBar While Quick Paste Is Open'],
        texts: [
          [
            'settings2',
            'Opening Quick Paste or Quick Clip Paste hides the main window and the history window, as on macOS. When it closes, they come back behind the app you pasted into.',
          ],
        ],
        words: 'quick paste quick clip paste hide main window history window',
        system: 'windows',
      },
      {
        title: ['settings2', 'Default border size for new clips'],
        texts: [
          [
            'settings2',
            'The left border of a clip that is added to a board, also from the history. Each clip can still get its own size where its color is chosen.',
          ],
        ],
        words: 'border width line edge',
      },
      {
        title: ['settings2', 'Keep multiple clips open'],
        texts: [
          [
            'settings2',
            'Keep saved clips open on any board when you open another one. When this is off, opening a clip closes the one that was open before.',
          ],
        ],
        words: 'expand several',
      },
      {
        title: ['settings2', 'Question before deleting'],
        texts: [
          [
            'settings2',
            'The second click on Delete confirms it. A double click can do that by accident. Without a question, only history items are deleted. Clips, boards and menu items always ask.',
          ],
          ['settings2', 'Ask, and confirm with a second click'],
          ['settings2', 'Ask, and ignore double clicks'],
          ['settings2', 'Delete history items without asking'],
        ],
        words: 'confirmation confirm remove',
      },
      {
        title: ['settings2', 'Single-Click Keyboard Focus'],
        texts: [
          [
            'settings2',
            'Set keyboard focus with a single click. Disables single-click copy/paste if set.',
          ],
        ],
        words: 'select arrow navigation',
      },
      {
        title: ['settings', 'Show collection name on the navbar'],
        texts: [
          ['settings', 'Display full name of selected collection on the navigation bar'],
        ],
        words: 'title bar',
      },
      {
        title: ['settings', 'Show disabled collections on the navbar list'],
        texts: [
          [
            'settings',
            'Display disabled collections name on the navigation bar under collections menu',
          ],
        ],
      },
      {
        title: ['settings2', 'Global System OS Hotkeys'],
        texts: [
          [
            'settings2',
            'Set system OS hotkeys to show/hide the main app window and quick paste window. Supports up to 3-key combinations.',
          ],
        ],
        words: 'shortcuts keyboard keys',
      },
      ...inCard('Global System OS Hotkeys', [
        {
          id: 'toggleWindows',
          title: ['settings2', 'Show/Hide Main App Window'],
          words: 'hotkeys shortcuts keyboard keys',
        },
        {
          id: 'quickPaste',
          title: ['settings2', 'Show/Hide Quick Paste Window'],
          words: 'hotkeys shortcuts keyboard keys',
        },
        {
          id: 'quickClipPaste',
          title: ['settings2', 'Show/Hide Quick Clip Paste Window'],
          words: 'hotkeys shortcuts keyboard keys clips boards tabs',
        },
      ]),
      {
        title: ['settings2', 'Hide the App Dock Icon'],
        texts: [
          [
            'settings2',
            'Remove PasteBar app icon from the macOS Dock while keeping the app running in the background. The app remains accessible via the menu bar icon. Requires an app restart to take effect.',
          ],
        ],
        system: 'macos',
      },
      {
        title: ['settings', 'Enable Clip Title Hover Show with Delay'],
        texts: [
          [
            'settings',
            'This option lets you control the display and timing of hover notes on clips. You can choose to show notes instantly or with a delay to prevent unintended popups.',
          ],
        ],
        words: 'tooltip seconds',
      },
      {
        title: ['settings', 'Clip Notes Popup Maximum Dimensions'],
        texts: [
          [
            'settings',
            'This option lets you customize the maximum width and height of the popup that displays clip notes, ensuring it fits comfortably within your desired size.',
          ],
        ],
        words: 'tooltip',
      },
      {
        title: ['settings2', 'Quick Paste and Quick Clip Paste Options'],
        id: 'Quick Paste Window Options',
        texts: [
          [
            'settings2',
            'Configure the behavior of the Quick Paste and Quick Clip Paste windows when selecting items. The same options apply to both windows.',
          ],
        ],
        words: 'clips boards',
      },
      ...inCard('Quick Paste Window Options', [
        {
          title: ['settings2', 'Copy items only (no auto-paste)'],
          texts: [
            [
              'settings2',
              'When enabled, clicking or pressing Enter on items in Quick Paste window will only copy them to clipboard without automatically pasting.',
            ],
          ],
        },
        {
          title: ['settings2', 'Single Click Copy/Paste action'],
          texts: [
            [
              'settings2',
              'When enabled, single click will copy/paste items in Quick Paste window. If global single click is also enabled, both settings work together.',
            ],
          ],
        },
        {
          title: ['settings2', 'Auto-close window after action'],
          texts: [
            [
              'settings2',
              'When enabled, the Quick Paste window will automatically close after copying or pasting an item.',
            ],
          ],
        },
        {
          title: ['settings2', 'Do not open links with a click'],
          texts: [
            [
              'settings2',
              'When enabled, links, emails and videos look and act like plain text in the Quick Paste window. A click only selects or pastes the item. Hold Ctrl, or Command on a Mac, to open them.',
            ],
          ],
          words: 'url website',
        },
        {
          title: ['settings2', 'Show Keyboard Help in Quick Clip Paste'],
          texts: [
            [
              'settings2',
              'The line of keys at the bottom of the Quick Clip Paste window. You can also hide it with the X at its end.',
            ],
          ],
          words: 'hints shortcuts keys',
        },
      ]),
      {
        title: ['settings2', 'Show Note Icons on Clips'],
        texts: [
          [
            'settings2',
            'Display persistent icons on clips that have notes to improve visual organization and make notes easier to discover.',
          ],
          ['settings2', 'Default Note Icon Type'],
        ],
        words: 'description',
      },
      {
        title: ['templates', 'globalTemplatesTitle'],
        texts: [['templates', 'globalTemplatesDescription']],
        words: 'snippets variables placeholders signature',
      },
      {
        id: 'isDatePlaceholdersEnabled',
        title: ['templates', 'Date and Time in Clips'],
        texts: [
          [
            'templates',
            'Write one of these words in a text clip, a template or a menu item, and the current date or time is filled in when you copy it. You can add a format after a colon. Clips with code and history items are not changed.',
          ],
          ['templates', 'Date format'],
          ['templates', 'Time format'],
        ],
        words: 'placeholders variables today now {{date}} {{time}} {{datetime}}',
      },
    ],
  },
  {
    path: 'backup-restore',
    title: ['backuprestore', 'Backup and Restore'],
    settings: [
      {
        title: ['backuprestore', 'Create Backup'],
        texts: [['backuprestore', 'Include images in backup']],
        words: 'save export data',
      },
      {
        title: ['backuprestore', 'Restore Data'],
        texts: [
          ['backuprestore', 'Auto Backup on Restore'],
          ['backuprestore', 'Restore from File...'],
          ['backuprestore', 'Available Backups'],
        ],
        words: 'import recover',
      },
      {
        title: ['backuprestore', 'Export and Import Settings'],
        texts: [
          [
            'backuprestore',
            'A file with your settings and hotkeys for another computer, without clips and history. The passcode and protected collections are not in it.',
          ],
        ],
        words: 'transfer json options preferences',
      },
    ],
  },
  {
    path: 'security',
    title: ['settings', 'Security'],
    settings: [
      {
        title: ['settings', 'Lock Screen Passcode'],
        texts: [
          [
            'settings',
            'Set a passcode to unlock the locked screen and protect your data from unauthorized access.',
          ],
        ],
        words: 'pin password protection',
      },
      {
        title: ['settings', 'Recovery Password for Lock Screen Passcode'],
        texts: [
          [
            'settings',
            "Set a recovery password to easily reset your lock screen passcode if forgotten. Your password will be securely stored in your device's OS storage.",
          ],
        ],
        words: 'pin',
      },
      {
        title: ['settings', 'Show Clipboard History Capture Control on Lock Screen'],
        texts: [
          [
            'settings',
            'Display clipboard history capture toggle on the locked application screen. This allows you to control history capture settings directly from the lock screen.',
          ],
        ],
      },
      {
        title: ['settings', 'Auto Lock the Screen on User Inactivity'],
        texts: [
          [
            'settings',
            'Enable auto lock the application screen after a certain period of inactivity, to prevent unauthorized access to your data.',
          ],
        ],
        words: 'timeout idle minutes autolock',
      },
      {
        title: ['settings', 'Require Screen Unlock at Application Start'],
        texts: [
          [
            'settings',
            'Enable screen unlock requirement on app launch for enhanced security, safeguarding data from unauthorized access.',
          ],
        ],
        words: 'passcode startup lock',
      },
    ],
  },
]
