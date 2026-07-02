/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/), [Tamagui](https://tamagui.dev/), [unistyles](https://reactnativeunistyles.vercel.app), etc.
 */

import '@/global.css';

import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#21170B',
    background: '#FFF7EA',
    backgroundElement: '#FFFFFF',
    backgroundSelected: '#FFF0D0',
    textSecondary: '#6F5A3C',
    accent: '#C77900',
    accentSoft: '#FFE7B5',
    success: '#168B4B',
    successSoft: '#DFF7E9',
    warning: '#A35708',
    warningSoft: '#FFF0D6',
    border: '#EAD9B8',
  },
  dark: {
    text: '#FFFFFF',
    background: '#170D02',
    backgroundElement: '#24170A',
    backgroundSelected: '#33220D',
    textSecondary: '#F0C783',
    accent: '#FFAC02',
    accentSoft: '#3A2608',
    success: '#4ADE80',
    successSoft: '#12331F',
    warning: '#FFBD38',
    warningSoft: '#3A2A13',
    border: '#5A3C14',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 980;
