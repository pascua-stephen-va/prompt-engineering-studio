import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import {
  CheckCircle2,
  ChevronDown,
  Clock,
  Compass,
  Download,
  FileDown,
  FileUp,
  Film,
  LogOut,
  Printer,
  RotateCcw,
  Share,
  Share2,
  ShieldCheck,
  Sliders,
  X,
} from 'lucide-react';
import appIconUrl from './assets/images/prompt_studio_icon_1795671606648.jpg';
import { ThemeToggle } from './ThemeToggle';
import { usePWAInstall } from './usePWAInstall';

export type StudioTabId = 'lesson' | 'tasks-1-3' | 'tasks-4-7';

export type StudioActionType =
  | 'export-txt'
  | 'share-link'
  | 'export-json'
  | 'import-json'
  | 'print'
  | 'reset-request';

interface HeaderSyncDetail {
  activeTab?: StudioTabId;
  completed?: number;
  total?: number;
}

interface HeaderAuthState {
  signedIn: boolean;
  uid: string | null;
  email: string | null;
  isInstructor: boolean;
  studentName: string | null;
  batchNumber: string | null;
  timerLabel: string | null;
  timerUrgency: 'normal' | 'warning' | 'critical';
}

const DEFAULT_AUTH_STATE: HeaderAuthState = {
  signedIn: false,
  uid: null,
  email: null,
  isInstructor: false,
  studentName: null,
  batchNumber: null,
  timerLabel: null,
  timerUrgency: 'normal',
};

const TABS: { id: StudioTabId; label: string; icon: typeof Compass }[] = [
  { id: 'lesson', label: 'Lesson', icon: Compass },
  { id: 'tasks-1-3', label: 'Tasks 1–3', icon: Sliders },
  { id: 'tasks-4-7', label: 'Tasks 4–7', icon: Film },
];

const SPRING_SNAPPY = { type: 'spring' as const, stiffness: 420, damping: 28, mass: 0.75 };

export function StudioHeader() {
  const [activeTab, setActiveTab] = useState<StudioTabId>('lesson');
  const [completed, setCompleted] = useState(0);
  const [total, setTotal] = useState(7);
  const [authState, setAuthState] = useState<HeaderAuthState>(DEFAULT_AUTH_STATE);
  const [menuOpen, setMenuOpen] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  // Sync state pushed from index.html script
  useEffect(() => {
    const handleSync = (e: Event) => {
      const detail = (e as CustomEvent<HeaderSyncDetail>).detail;
      if (!detail) return;
      if (detail.activeTab && TABS.some((t) => t.id === detail.activeTab)) {
        setActiveTab(detail.activeTab);
      }
      if (typeof detail.completed === 'number') setCompleted(detail.completed);
      if (typeof detail.total === 'number') setTotal(detail.total);
    };

    const handleAuthSync = (e: Event) => {
      const detail = (e as CustomEvent<Partial<HeaderAuthState>>).detail;
      if (!detail) return;
      setAuthState((prev) => ({ ...prev, ...detail }));
    };

    window.addEventListener('studio:state', handleSync);
    window.addEventListener('studio:auth-state', handleAuthSync);
    // Request initial snapshot once mounted
    window.dispatchEvent(new CustomEvent('studio:header-ready'));
    return () => {
      window.removeEventListener('studio:state', handleSync);
      window.removeEventListener('studio:auth-state', handleAuthSync);
    };
  }, []);

  // Close Actions menu on outside click or Escape
  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [menuOpen]);

  const handleSelectTab = (tabId: StudioTabId) => {
    setActiveTab(tabId);
    const win = window as unknown as { switchTab?: (id: string, scroll?: boolean) => void };
    if (typeof win.switchTab === 'function') {
      win.switchTab(tabId, true);
    }
  };

  const triggerAction = (action: StudioActionType) => {
    setMenuOpen(false);
    window.dispatchEvent(new CustomEvent('studio:action', { detail: { action } }));
  };

  const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
  const canShowInstall = !isInstalled && (isInstallable || isIOS);

  return (
    <MotionConfig reducedMotion="user">
      <header className="backdrop-blur-xl bg-white/88 dark:bg-[#0B0F19]/88 border-b border-slate-700/20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex flex-wrap lg:grid lg:grid-cols-[auto_1fr_auto] items-center justify-between gap-3">
          {/* Brand (Clean single-line identity, zero clutter badges) */}
          <motion.button
            type="button"
            onClick={() => handleSelectTab('lesson')}
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.97 }}
            transition={SPRING_SNAPPY}
            className="flex items-center gap-2.5 text-left cursor-pointer shrink-0 rounded-2xl focus-visible:outline-none"
          >
            <img
              src={appIconUrl}
              alt="Prompt Engineering Studio icon"
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-xl object-cover shadow-md shadow-indigo-500/20 ring-1 ring-white/15 shrink-0"
            />
            <span className="font-heading-hero text-base sm:text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
              Prompt Engineering
            </span>
          </motion.button>

          {/* Center Navigation: 3 Short Tabs (Inline on desktop, compact strip below on mobile) */}
          <nav
            aria-label="Curriculum sections"
            className="order-3 lg:order-2 w-full lg:w-auto flex justify-start lg:justify-center overflow-x-auto no-scrollbar"
          >
            <div
              role="tablist"
              className="inline-flex items-center gap-1 p-1 rounded-full bg-slate-100/90 dark:bg-slate-800/80 border border-slate-700/15"
            >
              {TABS.map(({ id, label, icon: Icon }) => {
                const isSelected = activeTab === id;
                return (
                  <motion.button
                    key={id}
                    type="button"
                    role="tab"
                    id={`tab-nav-${id}`}
                    aria-selected={isSelected}
                    aria-controls={`tab-${id}`}
                    onClick={() => handleSelectTab(id)}
                    whileTap={{ scale: 0.96 }}
                    className={`relative px-4 py-1.5 rounded-full text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer select-none whitespace-nowrap ${
                      isSelected
                        ? 'text-white'
                        : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {isSelected && (
                      <motion.span
                        layoutId="studio-active-tab-pill"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded-full bg-indigo-600 shadow-sm shadow-indigo-600/30"
                        aria-hidden="true"
                      />
                    )}
                    <Icon className="w-3.5 h-3.5 relative z-10 shrink-0" />
                    <span className="relative z-10">{label}</span>
                  </motion.button>
                );
              })}
            </div>
          </nav>

          {/* Right Controls: Role/Timer, Progress 0/7, Actions Dropdown, Theme Toggle */}
          <div className="order-2 lg:order-3 flex items-center gap-2 shrink-0">
            {/* Instructor Control Panel Trigger OR Live Student Countdown Timer */}
            {authState.isInstructor ? (
              <motion.button
                type="button"
                id="btn-open-instructor-panel"
                onClick={() => window.dispatchEvent(new CustomEvent('studio:open-instructor'))}
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.95 }}
                transition={SPRING_SNAPPY}
                title="Open Instructor Control Panel"
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold shadow-sm shadow-indigo-600/25 cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Instructor</span>
              </motion.button>
            ) : authState.timerLabel ? (
              <div
                id="header-session-timer"
                title={
                  authState.batchNumber
                    ? `${authState.batchNumber} · Time remaining`
                    : 'Session time remaining'
                }
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-extrabold tabular-nums ${
                  authState.timerUrgency === 'critical'
                    ? 'bg-rose-500/15 border-rose-500/40 text-rose-700 dark:text-rose-300 animate-pulse'
                    : authState.timerUrgency === 'warning'
                      ? 'bg-amber-500/15 border-amber-500/40 text-amber-800 dark:text-amber-300'
                      : 'bg-slate-100 dark:bg-slate-800/90 border-slate-700/20 text-slate-700 dark:text-slate-200'
                }`}
              >
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>{authState.timerLabel}</span>
              </div>
            ) : null}

            {/* Compact Progress Pill */}
            <motion.div
              key={`${completed}-${total}`}
              initial={{ scale: 0.92 }}
              animate={{ scale: 1 }}
              transition={SPRING_SNAPPY}
              title={`Completed ${completed} of ${total} tasks`}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-extrabold ${
                completed === total && total > 0
                  ? 'bg-teal-500/15 border-teal-500/40 text-teal-700 dark:text-teal-300'
                  : 'bg-slate-100 dark:bg-slate-800/90 border-slate-700/20 text-indigo-600 dark:text-indigo-400'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
              <span id="header-progress-count">
                {completed}/{total}
              </span>
            </motion.div>

            {/* Consolidated Actions Dropdown Menu */}
            <div className="relative" ref={menuRef}>
              <motion.button
                type="button"
                id="btn-header-actions"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((prev) => !prev)}
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.95 }}
                transition={SPRING_SNAPPY}
                className="px-3.5 py-2 rounded-full text-xs sm:text-sm font-bold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-700/20 flex items-center gap-1.5 cursor-pointer"
              >
                <span>Actions</span>
                <motion.span
                  animate={{ rotate: menuOpen ? 180 : 0 }}
                  transition={SPRING_SNAPPY}
                  className="flex items-center"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                </motion.span>
              </motion.button>

              <AnimatePresence>
                {menuOpen && (
                  <motion.div
                    role="menu"
                    aria-label="Session actions"
                    initial={{ opacity: 0, y: -8, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.96 }}
                    transition={{ type: 'spring', stiffness: 450, damping: 30 }}
                    className="absolute right-0 mt-2 w-60 origin-top-right rounded-2xl bg-white dark:bg-slate-900 border border-slate-700/20 dark:border-slate-700/60 shadow-2xl p-1.5 z-50 text-xs font-semibold text-slate-800 dark:text-slate-200"
                  >
                    {authState.signedIn && (
                      <>
                        <div className="px-3 py-2 rounded-xl bg-slate-100/80 dark:bg-slate-800/70 mb-1">
                          <div className="font-bold text-slate-900 dark:text-white truncate">
                            {authState.studentName || authState.email}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {authState.isInstructor
                              ? 'Instructor Access'
                              : authState.batchNumber || authState.email}
                          </div>
                        </div>
                      </>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => triggerAction('export-txt')}
                      className="w-full px-3 py-2 rounded-xl hover:bg-indigo-500/10 hover:text-indigo-600 dark:hover:text-indigo-300 flex items-center gap-2.5 text-left cursor-pointer"
                    >
                      <Download className="w-4 h-4 text-indigo-500 shrink-0" />
                      <span>Export Workbook (.txt)</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => triggerAction('share-link')}
                      className="w-full px-3 py-2 rounded-xl hover:bg-teal-500/10 hover:text-teal-700 dark:hover:text-teal-300 flex items-center gap-2.5 text-left cursor-pointer"
                    >
                      <Share2 className="w-4 h-4 text-teal-500 shrink-0" />
                      <span>Copy Share Link</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => triggerAction('export-json')}
                      className="w-full px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 text-left cursor-pointer"
                    >
                      <FileDown className="w-4 h-4 text-slate-500 shrink-0" />
                      <span>Export JSON Backup</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => triggerAction('import-json')}
                      className="w-full px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 text-left cursor-pointer"
                    >
                      <FileUp className="w-4 h-4 text-slate-500 shrink-0" />
                      <span>Import JSON Backup</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => triggerAction('print')}
                      className="w-full px-3 py-2 rounded-xl hover:bg-amber-500/10 hover:text-amber-700 dark:hover:text-amber-300 flex items-center gap-2.5 text-left cursor-pointer"
                    >
                      <Printer className="w-4 h-4 text-amber-500 shrink-0" />
                      <span>Print / Save PDF</span>
                    </button>

                    {canShowInstall && (
                      <>
                        <div className="my-1 border-t border-slate-200 dark:border-slate-800" />
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setMenuOpen(false);
                            if (isInstallable) {
                              install();
                            } else if (isIOS) {
                              setShowIOSGuide(true);
                            }
                          }}
                          className="w-full px-3 py-2 rounded-xl hover:bg-teal-500/10 text-teal-700 dark:text-teal-300 flex items-center gap-2.5 text-left cursor-pointer"
                        >
                          {isIOS ? (
                            <Share className="w-4 h-4 shrink-0" />
                          ) : (
                            <Download className="w-4 h-4 shrink-0" />
                          )}
                          <span>Install App (Offline)</span>
                        </button>
                      </>
                    )}

                    <div className="my-1 border-t border-slate-200 dark:border-slate-800" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => triggerAction('reset-request')}
                      className="w-full px-3 py-2 rounded-xl hover:bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center gap-2.5 text-left cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4 shrink-0" />
                      <span>Reset Session</span>
                    </button>

                    {authState.signedIn && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMenuOpen(false);
                          window.dispatchEvent(new CustomEvent('studio:request-signout'));
                        }}
                        className="w-full px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center gap-2.5 text-left cursor-pointer"
                      >
                        <LogOut className="w-4 h-4 shrink-0" />
                        <span>Sign Out</span>
                      </button>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Framer Motion 180deg Theme Toggle */}
            <ThemeToggle />
          </div>
        </div>

        {/* Framer Motion Spring Progress Bar */}
        <div
          className="h-1 w-full bg-slate-200/70 dark:bg-slate-800/80 overflow-hidden"
          aria-hidden="true"
        >
          <motion.div
            id="header-progress-bar"
            className="h-full bg-gradient-to-r from-indigo-500 via-teal-500 to-emerald-400"
            initial={false}
            animate={{ width: `${pct}%` }}
            transition={{ type: 'spring', stiffness: 180, damping: 26 }}
          />
        </div>
      </header>

      {/* iOS Safari Add-to-Home-Screen Modal (Framer Motion) */}
      <AnimatePresence>
        {showIOSGuide && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowIOSGuide(false);
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 10 }}
              transition={SPRING_SNAPPY}
              className="w-full max-w-sm rounded-3xl bg-slate-900 border border-slate-700/50 p-6 space-y-4 text-slate-100 shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <h3 id="ios-install-title" className="text-lg font-bold text-white">
                  Install on iPhone / iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1.5 rounded-full hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
                  aria-label="Close install instructions"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="space-y-2 text-xs sm:text-sm text-slate-300 list-decimal list-inside">
                <li>
                  Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.
                </li>
                <li>
                  Scroll down and tap <strong>Add to Home Screen</strong>.
                </li>
                <li>
                  Tap <strong>Add</strong> to launch PromptStudio offline anytime.
                </li>
              </ol>
              <motion.button
                type="button"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.96 }}
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-2.5 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs sm:text-sm cursor-pointer"
              >
                Got It
              </motion.button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
}
