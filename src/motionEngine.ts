import { animate, stagger } from 'framer-motion';

const SPRING_SNAPPY = { type: 'spring' as const, stiffness: 420, damping: 28, mass: 0.7 };
const SPRING_SMOOTH = { type: 'spring' as const, stiffness: 260, damping: 26, mass: 0.85 };

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export const studioMotion = {
  /** Smoothly animate a tab panel and stagger-reveal its top-level cards/sections */
  enterTabPanel(panel: HTMLElement | null) {
    if (!panel) return;
    if (prefersReducedMotion()) {
      panel.style.opacity = '1';
      panel.style.transform = 'none';
      return;
    }

    animate(
      panel,
      { opacity: [0, 1], y: [14, 0] },
      { duration: 0.34, ease: [0.22, 1, 0.36, 1] }
    );

    const children = panel.querySelectorAll<HTMLElement>(':scope > section, :scope > div');
    if (children.length > 0) {
      animate(
        children,
        { opacity: [0, 1], y: [18, 0] },
        {
          duration: 0.42,
          delay: stagger(0.055, { startDelay: 0.03 }),
          ease: [0.22, 1, 0.36, 1],
        }
      );
    }
  },

  /** Spring-animate a horizontal meter/progress bar width */
  animateBarWidth(el: HTMLElement | null, pct: number) {
    if (!el) return;
    const clamped = Math.max(0, Math.min(100, pct));
    if (prefersReducedMotion()) {
      el.style.width = `${clamped}%`;
      return;
    }
    animate(el, { width: `${clamped}%` }, SPRING_SMOOTH);
  },

  /** Tactile spring pulse when a copy button succeeds or a task/frame is checked off */
  pulseSuccess(el: HTMLElement | null) {
    if (!el || prefersReducedMotion()) return;
    animate(
      el,
      { scale: [1, 1.045, 1] },
      { duration: 0.32, ease: [0.34, 1.56, 0.64, 1] }
    );
  },

  /** Subtle spring lift/glow reward on completed task sections or sub-cards */
  pulseReward(el: HTMLElement | null) {
    if (!el || prefersReducedMotion()) return;
    animate(
      el,
      { scale: [1, 1.014, 1] },
      { duration: 0.34, ease: [0.22, 1, 0.36, 1] }
    );
  },

  /** Attach delegated Framer Motion spring hover/press physics to all pills & interactive buttons */
  initTactileMotion() {
    if (typeof document === 'undefined') return;
    const selector = '.m3-pill, .m3-spring, .mirror-preset-btn';

    document.addEventListener(
      'pointerenter',
      (e) => {
        if (prefersReducedMotion()) return;
        const target = (e.target as HTMLElement | null)?.closest?.(selector) as HTMLElement | null;
        if (!target || target.closest('#studio-header-root') || target.closest('#studio-overlays-root')) return;
        animate(target, { y: -1.5, scale: 1.015 }, SPRING_SNAPPY);
      },
      true
    );

    document.addEventListener(
      'pointerleave',
      (e) => {
        if (prefersReducedMotion()) return;
        const target = (e.target as HTMLElement | null)?.closest?.(selector) as HTMLElement | null;
        if (!target || target.closest('#studio-header-root') || target.closest('#studio-overlays-root')) return;
        animate(target, { y: 0, scale: 1 }, SPRING_SNAPPY);
      },
      true
    );

    document.addEventListener(
      'pointerdown',
      (e) => {
        if (prefersReducedMotion()) return;
        const target = (e.target as HTMLElement | null)?.closest?.(selector) as HTMLElement | null;
        if (!target || target.closest('#studio-header-root') || target.closest('#studio-overlays-root')) return;
        animate(target, { scale: 0.95 }, SPRING_SNAPPY);
      },
      true
    );

    document.addEventListener(
      'pointerup',
      (e) => {
        if (prefersReducedMotion()) return;
        const target = (e.target as HTMLElement | null)?.closest?.(selector) as HTMLElement | null;
        if (!target || target.closest('#studio-header-root') || target.closest('#studio-overlays-root')) return;
        animate(target, { scale: 1 }, SPRING_SNAPPY);
      },
      true
    );
  },

  /** Animate collapsible <details.collapsible-guide> chevron rotation & content reveal */
  initCollapsibleMotion() {
    if (typeof document === 'undefined') return;
    document.querySelectorAll<HTMLDetailsElement>('details.collapsible-guide').forEach((det) => {
      const chevron = det.querySelector<HTMLElement>('.collapsible-chevron');
      if (chevron) {
        chevron.style.transform = det.open ? 'rotate(180deg)' : 'rotate(0deg)';
      }

      det.addEventListener('toggle', () => {
        const icon = det.querySelector<HTMLElement>('.collapsible-chevron');
        if (icon) {
          if (prefersReducedMotion()) {
            icon.style.transform = det.open ? 'rotate(180deg)' : 'rotate(0deg)';
          } else {
            animate(icon, { rotate: det.open ? 180 : 0 }, SPRING_SNAPPY);
          }
        }
        if (det.open && !prefersReducedMotion()) {
          const content = det.querySelector<HTMLElement>(':scope > :not(summary)');
          if (content) {
            animate(
              content,
              { opacity: [0, 1], y: [-6, 0] },
              { duration: 0.28, ease: [0.22, 1, 0.36, 1] }
            );
          }
        }
      });
    });
  },
};

declare global {
  interface Window {
    studioMotion?: typeof studioMotion;
  }
}
