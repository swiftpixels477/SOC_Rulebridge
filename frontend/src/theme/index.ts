// Typed surface over the vendored Crystalline module. App code imports from here only.
import type { ThemeOptions } from '@mui/material/styles';
import './augment';
import * as raw from './crystallineMuiTheme';

export type Mode = 'light' | 'dark';
type Names = { cookie?: string; event?: string };

export const THEME_COOKIE: string = raw.THEME_COOKIE;
export const THEME_CHANGE_EVENT: string = raw.THEME_CHANGE_EVENT;

export const crystallineTokens = raw.crystallineTokens as unknown as {
  light: Record<string, string>;
  dark: Record<string, string>;
};

export const crystallineThemeOptions = raw.crystallineThemeOptions as unknown as (opts?: {
  mode?: Mode;
  emitCssVariables?: boolean;
  glassCards?: boolean;
}) => ThemeOptions;

export const applyThemeMode = raw.applyThemeMode as unknown as (mode: Mode, names?: Names) => Mode;
export const readThemeCookie = raw.readThemeCookie as unknown as (names?: Names) => string | null;
export const resolveInitialMode = raw.resolveInitialMode as unknown as (names?: Names) => Mode;
