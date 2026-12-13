import { getHotkeys } from '~/lib/hotkeys'

import type { IntroScreen } from './WhatsNewIntro'

/** Quick Clip Paste, and Quick Paste while it has no hotkey */
export async function getIntroScreens(): Promise<IntroScreen[]> {
  try {
    const hotkeys = await getHotkeys()
    const hasQuickPasteHotkey = hotkeys.some(
      ({ action, label }) => action === 'quickPaste' && label
    )
    return hasQuickPasteHotkey ? ['quickClipPaste'] : ['quickClipPaste', 'quickPaste']
  } catch (error) {
    console.error('Failed to read the hotkeys', error)
    return ['quickClipPaste']
  }
}
