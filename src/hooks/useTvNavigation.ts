import { useEffect, useState } from 'react';

export function isTvUserAgent(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const search = typeof window !== 'undefined' ? window.location.search : '';
  if (search.includes('tv=1')) return true;
  return /\b(AFT[A-Z0-9]*|AndroidTV|GoogleTV|SMART-TV|SmartTV|BRAVIA|SHIELD|MIBOX|FireTV|CrKey|AwdrexTV)\b/i.test(
    ua
  );
}

function getFocusableElements(): HTMLElement[] {
  const modalScopes = Array.from(
    document.querySelectorAll<HTMLElement>('[data-tv-modal="true"]')
  ).filter((el) => el.offsetParent !== null || getComputedStyle(el).position === 'fixed');

  const root: ParentNode =
    modalScopes.length > 0 ? modalScopes[modalScopes.length - 1] : document;

  const candidates = Array.from(
    root.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [data-tv-focusable="true"], [tabindex]:not([tabindex="-1"])'
    )
  );

  return candidates.filter((el) => {
    const style = window.getComputedStyle(el);
    if (
      style.display === 'none' ||
      style.visibility === 'hidden' ||
      style.opacity === '0' ||
      style.pointerEvents === 'none'
    ) {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width >= 4 && rect.height >= 4;
  });
}

type Direction = 'up' | 'down' | 'left' | 'right';

function findNextFocusable(
  current: HTMLElement | null,
  elements: HTMLElement[],
  dir: Direction
): HTMLElement | null {
  if (elements.length === 0) return null;
  if (!current || !elements.includes(current)) {
    return elements[0];
  }

  const cur = current.getBoundingClientRect();
  const cx = cur.left + cur.width / 2;
  const cy = cur.top + cur.height / 2;

  let best: HTMLElement | null = null;
  let bestScore = Infinity;

  for (const el of elements) {
    if (el === current) continue;
    const rect = el.getBoundingClientRect();
    const tx = rect.left + rect.width / 2;
    const ty = rect.top + rect.height / 2;

    const dx = tx - cx;
    const dy = ty - cy;

    let primaryDist = 0;
    let secondaryDist = 0;

    if (dir === 'right') {
      if (dx <= 6) continue;
      primaryDist = dx;
      secondaryDist = Math.abs(dy);
    } else if (dir === 'left') {
      if (dx >= -6) continue;
      primaryDist = -dx;
      secondaryDist = Math.abs(dy);
    } else if (dir === 'down') {
      if (dy <= 6) continue;
      primaryDist = dy;
      secondaryDist = Math.abs(dx);
    } else if (dir === 'up') {
      if (dy >= -6) continue;
      primaryDist = -dy;
      secondaryDist = Math.abs(dx);
    }

    // Weight cross-axis distance more heavily so moving vertically/horizontally stays aligned in rows & grids
    const score = primaryDist + secondaryDist * 2.4;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }

  return best;
}

export function useTvNavigation() {
  const [isTvMode, setIsTvMode] = useState<boolean>(() => isTvUserAgent());

  useEffect(() => {
    const root = document.documentElement;
    if (isTvMode) {
      root.classList.add('tv-mode');
    } else {
      root.classList.remove('tv-mode');
    }
  }, [isTvMode]);

  useEffect(() => {
    const enableRemoteFocusHighlight = () => {
      document.documentElement.classList.add('tv-remote-active');
      if (isTvUserAgent()) {
        setIsTvMode(true);
      }
    };

    const disableRemoteFocusHighlight = () => {
      document.documentElement.classList.remove('tv-remote-active');
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const activeEl = document.activeElement as HTMLElement | null;
      const isEditableEl = (el: HTMLElement | null) => {
        if (!el) return false;
        const elTag = el.tagName?.toLowerCase();
        const elInputType =
          el instanceof HTMLInputElement ? el.type.toLowerCase() : '';
        return (
          elTag === 'textarea' ||
          elTag === 'select' ||
          (elTag === 'input' &&
            elInputType !== 'range' &&
            elInputType !== 'button' &&
            elInputType !== 'submit') ||
          el.isContentEditable
        );
      };

      const tag = target?.tagName?.toLowerCase();
      const inputType =
        target instanceof HTMLInputElement ? target.type.toLowerCase() : '';

      const isTextEntry = isEditableEl(target) || isEditableEl(activeEl);

      if (e.key === 'Escape' || e.key === 'BrowserBack' || e.key === 'GoBack') {
        window.dispatchEvent(new CustomEvent('awdrex-tv-back'));
        return;
      }

      if (e.key === 'Backspace' && !isTextEntry) {
        const tvActive =
          isTvUserAgent() ||
          document.documentElement.classList.contains('tv-remote-active');
        if (tvActive) {
          e.preventDefault();
          window.dispatchEvent(new CustomEvent('awdrex-tv-back'));
        }
        return;
      }

      if (isTextEntry) {
        return;
      }

      const dirMap: Record<string, Direction> = {
        ArrowUp: 'up',
        ArrowDown: 'down',
        ArrowLeft: 'left',
        ArrowRight: 'right',
      };

      const dir = dirMap[e.key];
      if (dir) {
        // Keep left/right arrow adjustment working natively on seek sliders
        if (tag === 'input' && inputType === 'range' && (dir === 'left' || dir === 'right')) {
          return;
        }
        e.preventDefault();
        enableRemoteFocusHighlight();

        const active =
          document.activeElement instanceof HTMLElement ? document.activeElement : null;
        const focusables = getFocusableElements();
        const next = findNextFocusable(active, focusables, dir);
        if (next) {
          next.focus({ preventScroll: true });
          next.scrollIntoView({
            block: 'nearest',
            inline: 'nearest',
            behavior: 'smooth',
          });
        }
        return;
      }

      if ((e.key === 'Enter' || e.key === ' ') && target) {
        if (tag !== 'button' && tag !== 'a' && tag !== 'input' && tag !== 'select') {
          e.preventDefault();
          target.click();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, { capture: false });
    window.addEventListener('pointerdown', disableRemoteFocusHighlight, { passive: true });
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('pointerdown', disableRemoteFocusHighlight);
    };
  }, []);

  return { isTvMode };
}
