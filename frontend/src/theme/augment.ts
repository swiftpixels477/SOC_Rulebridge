import type { CSSProperties } from 'react';

export interface SidebarPalette {
  background: string;
  app: string;
  page: string;
  pageColor: string;
  activeBackground: string;
  hoverBackground: string;
  textActive: string;
  textInactive: string;
  textSection: string;
  textSectionInactive: string;
  divider: string;
  iconActive: string;
  iconInactive: string;
  chevronOpen: string;
  chevronClosed: string;
  scrollbarThumb: string;
  width: number;
}

export interface HeaderPalette {
  background: string;
  backgroundOpaque: string;
  text: string;
  border: string;
  blur: string;
  height: number;
}

declare module '@mui/material/styles' {
  interface Palette {
    sidebar: SidebarPalette;
    header: HeaderPalette;
    crystalline: Record<string, string>;
  }
  interface PaletteOptions {
    sidebar?: SidebarPalette;
    header?: HeaderPalette;
    crystalline?: Record<string, string>;
  }
  interface TypographyVariants {
    eyebrow: CSSProperties;
  }
  interface TypographyVariantsOptions {
    eyebrow?: CSSProperties;
  }
}

declare module '@mui/material/Typography' {
  interface TypographyPropsVariantOverrides {
    eyebrow: true;
  }
}
