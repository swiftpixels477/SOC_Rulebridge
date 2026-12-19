import type { ReactNode } from 'react';
import { BookIcon, ClipboardTextIcon, FileTextIcon, SettingsIcon } from '../components/icons';

export interface NavItem {
  key: string;
  label: string;
  href: string;
  icon: ReactNode;
}

export interface NavSection {
  label: string;
  items: NavItem[];
}

// The navigation landmark's id; the menu button points at it with aria-controls.
export const NAV_ID = 'primary-nav';

export const NAV: NavSection[] = [
  {
    label: 'Navigation',
    items: [
      { key: 'scans', label: 'Scans', href: '/', icon: <FileTextIcon /> },
      { key: 'rules', label: 'Rules', href: '/rules', icon: <ClipboardTextIcon /> },
      { key: 'environment', label: 'Environment', href: '/environment', icon: <SettingsIcon /> },
      { key: 'about', label: 'About', href: '/about', icon: <BookIcon /> },
    ],
  },
];

export function activeKeyFor(pathname: string): string {
  if (pathname === '/' || pathname.startsWith('/scans/')) return 'scans';
  if (pathname === '/rules') return 'rules';
  if (pathname === '/environment') return 'environment';
  if (pathname === '/about') return 'about';
  return '';
}
