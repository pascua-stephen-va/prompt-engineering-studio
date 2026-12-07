import { useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { Check, CheckCircle, RotateCcw, WifiOff, X } from 'lucide-react';
import { useOnlineStatus } from './usePWAInstall';

type ActiveModal = 'script' | 'reset' | null;

const SPRING_MODAL = { type: 'spring' as const, stiffness: 380, damping: 28, mass: 0.8 };
const SPRING_TOAST = { type: 'spring' as const, stiffness: 420, damping: 28 };

export function StudioOverlays() {
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [toast, setToast] = useState<{ id: number; message: string } | null>(null);
  const [savedVisible, setSavedVisible] = useState(false);
  const isOnline = useOnlineStatus();

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let savedDelayTimer: ReturnType<typeof setTimeout> | null = null;
    let savedHideTimer: ReturnType<typeof setTimeout> | null = null;

    const onToast = (e: Event) => {
      const msg = (e as CustomEvent<{ message?: string }>).detail?.message;
      if (!msg) return;
      setToast({ id: Date.now(), message: msg });
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setToast(null), 2600);
    };

    const showSavedToast = () => {
      setSavedVisible(true);
      if (savedHideTimer) clearTimeout(savedHideTimer);
      savedHideTimer = setTimeout(() => setSavedVisible(false), 1800);
    };

    const onSaved = (e: Event) => {
      const immediate = Boolean((e as CustomEvent<{ immediate?: boolean }>).detail?.immediate);
      if (savedDelayTimer) {
        clearTimeout(savedDelayTimer);
        savedDelayTimer = null;
      }
      if (immediate) {
        showSavedToast();
      } else {
        savedDelayTimer = setTimeout(showSavedToast, 450);
      }
    };

    const onOpenModal = (e: Event) => {
      const modal = (e as CustomEvent<{ modal?: ActiveModal }>).detail?.modal ?? null;
      setActiveModal(modal);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveModal(null);
    };

    window.addEventListener('studio:toast', onToast);
    window.addEventListener('studio:saved', onSaved);
    window.addEventListener('studio:open-modal', onOpenModal);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      if (timer) clearTimeout(timer);
      if (savedDelayTimer) clearTimeout(savedDelayTimer);
      if (savedHideTimer) clearTimeout(savedHideTimer);
      window.removeEventListener('studio:toast', onToast);
      window.removeEventListener('studio:saved', onSaved);
      window.removeEventListener('studio:open-modal', onOpenModal);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const confirmReset = () => {
    setActiveModal(null);
    window.dispatchEvent(new CustomEvent('studio:confirm-reset'));
  };

  return (
    <MotionConfig reducedMotion="user">
      {/* 5-Scene Structure Blueprint Modal */}
      <AnimatePresence>
        {activeModal === 'script' && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) setActiveModal(null);
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.93, y: 18 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              transition={SPRING_MODAL}
              className="relative w-full max-w-3xl max-h-[90vh] overflow-y-auto bg-slate-900 border border-slate-700/50 rounded-3xl p-6 sm:p-8 space-y-6 text-slate-100 shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-slate-800 pb-4">
                <div>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-teal-500/20 text-teal-300 border border-teal-500/30">
                    Freestyle Storytelling Blueprint
                  </span>
                  <h3 id="modal-title" className="text-xl font-bold text-white mt-1">
                    5-Scene Cinematic Video Structure (6s or 10s per Scene · 30s–50s Total)
                  </h3>
                </div>
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.08 }}
                  whileTap={{ scale: 0.92 }}
                  onClick={() => setActiveModal(null)}
                  className="p-2 rounded-full hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
                  aria-label="Close modal"
                >
                  <X className="w-5 h-5" />
                </motion.button>
              </div>

              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                Every scene generated by your AI Tool in Task 3 follows this 5-beat storytelling arc—with your chosen <strong>6s or 10s</strong> clip duration per scene—and outputs four reusable pieces: <strong>A. Voiceover (8–12 words for 6s · 12–20 words for 10s)</strong>, <strong>B. Text on Screen (ALL CAPS, ≤8 words)</strong>, <strong>C. Text to Image Prompt</strong>, and <strong>D. Negative Prompt</strong>.
              </p>

              <div className="space-y-3 text-xs sm:text-sm">
                {[
                  {
                    color: 'text-indigo-400',
                    title: 'SCENE 1 · HOOK (6s or 10s) · Medium Shot',
                    desc: 'Establish your chosen setting, introduce your character exactly as built in Task 1 & 2, and open with a scroll-stopping hook.',
                  },
                  {
                    color: 'text-teal-400',
                    title: 'SCENE 2 · CONTEXT (6s or 10s) · Focused Detail',
                    desc: "Show the character's daily routine, goal, or central conflict through a closer visual detail.",
                  },
                  {
                    color: 'text-indigo-400',
                    title: 'SCENE 3 · RE-HOOK (6s or 10s) · Movement / Traversal',
                    desc: 'Introduce a turning point, obstacle, surprise twist, or shift in perspective to hold attention mid-video.',
                  },
                  {
                    color: 'text-amber-400',
                    title: 'SCENE 4 · VALUE (6s or 10s) · Intimate Close-Up',
                    desc: 'Reveal the deeper meaning, emotional realization, or core takeaway of your story.',
                  },
                  {
                    color: 'text-teal-400',
                    title: 'SCENE 5 · REWARD (6s or 10s) · Wide Atmospheric Shot',
                    desc: 'Resolve the story with your chosen outcome—triumphant, unexpected, reflective, or open-ended—and a memorable final line.',
                  },
                ].map((scene, idx) => (
                  <motion.div
                    key={scene.title}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.04 * idx, duration: 0.25 }}
                    className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-1"
                  >
                    <div className={`font-bold ${scene.color}`}>{scene.title}</div>
                    <p className="text-slate-300">{scene.desc}</p>
                  </motion.div>
                ))}
              </div>

              <div className="flex justify-end pt-2 border-t border-slate-800">
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.03 }}
                  whileTap={{ scale: 0.96 }}
                  onClick={() => setActiveModal(null)}
                  className="px-5 py-2.5 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs sm:text-sm cursor-pointer"
                >
                  Got It
                </motion.button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Reset Session Confirmation Modal */}
      <AnimatePresence>
        {activeModal === 'reset' && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-labelledby="reset-modal-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) setActiveModal(null);
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 10 }}
              transition={SPRING_MODAL}
              className="relative w-full max-w-md bg-slate-900 border border-slate-700/50 rounded-3xl p-6 space-y-5 text-slate-100 shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-rose-500/20 text-rose-400 flex items-center justify-center">
                    <RotateCcw className="w-4 h-4" />
                  </div>
                  <h3 id="reset-modal-title" className="text-lg font-bold text-white">
                    Reset Session?
                  </h3>
                </div>
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.08 }}
                  whileTap={{ scale: 0.92 }}
                  onClick={() => setActiveModal(null)}
                  className="p-2 rounded-full hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
                  aria-label="Close reset dialog"
                >
                  <X className="w-4 h-4" />
                </motion.button>
              </div>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                This clears your auto-saved freestyle inputs, custom negative exclusions, story direction, and task/frame/clip checkboxes back to starter defaults. Your color theme stays unchanged.
              </p>
              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-800">
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.03 }}
                  whileTap={{ scale: 0.96 }}
                  onClick={() => setActiveModal(null)}
                  className="px-4 py-2 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs sm:text-sm cursor-pointer"
                >
                  Cancel
                </motion.button>
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.03 }}
                  whileTap={{ scale: 0.96 }}
                  onClick={confirmReset}
                  className="px-5 py-2 rounded-full bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs sm:text-sm cursor-pointer"
                >
                  Reset Everything
                </motion.button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Framer Motion Bottom-Right Toast Stack (Action Toast + Non-Intrusive 'Saved' Confirmation) */}
      <div
        role="status"
        aria-live="polite"
        className="no-print fixed bottom-6 right-6 z-50 pointer-events-none flex flex-col items-end gap-2"
      >
        <AnimatePresence mode="wait">
          {toast && (
            <motion.div
              key={toast.id}
              layout
              initial={{ opacity: 0, y: 20, scale: 0.92 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 14, scale: 0.95 }}
              transition={SPRING_TOAST}
              className="px-5 py-3 rounded-full bg-slate-900 dark:bg-indigo-600 text-white text-xs sm:text-sm font-bold shadow-2xl flex items-center gap-2 border border-white/15"
            >
              <CheckCircle className="w-4 h-4 text-teal-300 shrink-0" />
              <span>{toast.message}</span>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {savedVisible && (
            <motion.div
              key="autosave-toast"
              layout
              initial={{ opacity: 0, y: 10, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              transition={SPRING_TOAST}
              className="px-3.5 py-1.5 rounded-full bg-slate-900/90 dark:bg-slate-800/95 backdrop-blur-md text-slate-100 text-xs font-semibold shadow-lg flex items-center gap-1.5 border border-emerald-500/35"
            >
              <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Saved</span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Framer Motion Offline Status Indicator */}
      <AnimatePresence>
        {!isOnline && (
          <motion.div
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: 20, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 14, scale: 0.94 }}
            transition={SPRING_TOAST}
            className="no-print fixed bottom-6 left-6 z-50 flex items-center gap-2 rounded-full bg-amber-600 px-4 py-2 text-xs font-bold text-white shadow-2xl border border-white/20"
          >
            <WifiOff className="w-3.5 h-3.5 shrink-0" />
            <span>Offline Mode — Your studio &amp; saved progress still work.</span>
          </motion.div>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
}
