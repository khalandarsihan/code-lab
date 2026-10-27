// A friendly Blockly theme for young students: the "Zelos" shapes (rounded, large touch targets), bigger text, and
// colours with at least 4.5:1 contrast against the white block text (the same hues as the design tokens in ui/tokens.css;
// Blockly needs literal colours, so they are repeated here).
import * as Blockly from 'blockly/core'

const style = (colourPrimary, colourSecondary, colourTertiary) => ({ colourPrimary, colourSecondary, colourTertiary })

export const THEME_NAME = 'codelab'
const themes = {}

/** The Blockly theme for 'light' or 'dark'. The blocks keep their colours (white text on each, 4.5:1 or better); the canvas around them follows the app. */
export function codelabTheme(mode = 'light') {
  const name = mode === 'dark' ? `${THEME_NAME}-dark` : THEME_NAME
  themes[name] ??= Blockly.Theme.defineTheme(name, {
    name,
    base: Blockly.Themes.Zelos,
    blockStyles: {
      start_blocks: { ...style('#312e81', '#4338ca', '#1e1b4b'), hat: 'cap' },
      motion_blocks: style('#1d4ed8', '#3b6de0', '#1e3a8a'),
      sensing_blocks: style('#0f766e', '#2a948b', '#134e4a'),
      loops_blocks: style('#b45309', '#c9701f', '#78350f'),
      logic_blocks: style('#7e22ce', '#9a45e0', '#581c87'),
      functions_blocks: style('#be185d', '#d03a7a', '#831843'),
      variables_blocks: style('#15803d', '#339a56', '#14532d'),
    },
    categoryStyles: {
      motion_category: { colour: '#1d4ed8' },
      sensing_category: { colour: '#0f766e' },
      loops_category: { colour: '#b45309' },
      logic_category: { colour: '#7e22ce' },
      functions_category: { colour: '#be185d' },
      variables_category: { colour: '#15803d' },
    },
    componentStyles:
      mode === 'dark'
        ? {
            workspaceBackgroundColour: '#1a1f36',
            toolboxBackgroundColour: '#171b2e',
            toolboxForegroundColour: '#eef0fb',
            flyoutBackgroundColour: '#20263f',
            flyoutForegroundColour: '#eef0fb',
            flyoutOpacity: 1,
            scrollbarColour: '#6c75a3',
            insertionMarkerColour: '#eef0fb',
            insertionMarkerOpacity: 0.3,
            markerColour: '#7aa7ff',
            cursorColour: '#7aa7ff',
          }
        : {
            workspaceBackgroundColour: '#f5f7ff',
            toolboxBackgroundColour: '#ffffff',
            toolboxForegroundColour: '#14172b',
            flyoutBackgroundColour: '#eef1fb',
            flyoutForegroundColour: '#14172b',
            flyoutOpacity: 1,
            scrollbarColour: '#b9c1dc',
            insertionMarkerColour: '#14172b',
            insertionMarkerOpacity: 0.25,
            markerColour: '#1a56db',
            cursorColour: '#1a56db',
          },
    fontStyle: { family: 'Inter Variable, Segoe UI, system-ui, sans-serif', weight: '600', size: 15 },
    startHats: true,
  })
  return themes[name]
}
