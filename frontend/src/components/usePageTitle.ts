import { useEffect } from 'react';

// Each page names itself so the tab title and screen readers follow navigation (WCAG 2.4.2).
export function usePageTitle(title: string) {
  useEffect(() => {
    document.title = `${title} · RuleBridge`;
  }, [title]);
}
