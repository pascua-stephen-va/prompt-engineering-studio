import { Component, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Bot,
  Camera,
  Check,
  CheckCircle,
  CheckCircle2,
  ChevronDown,
  Circle,
  Clapperboard,
  Code,
  Columns,
  Compass,
  Copy,
  Download,
  Eye,
  FileDown,
  FileUp,
  Film,
  FolderCheck,
  Gauge,
  Link2,
  MessageSquareLock,
  MessageSquareText,
  Mic,
  Plus,
  PlusCircle,
  Printer,
  RefreshCw,
  RotateCcw,
  Share2,
  Sliders,
  Sparkles,
  Terminal,
  Wand2,
  X,
  createIcons,
} from 'lucide';
import { registerSW } from 'virtual:pwa-register';
import { StudioHeader } from './StudioHeader';
import { StudioOverlays } from './StudioOverlays';
import { ClassroomRuntime } from './ClassroomRuntime';
import { studioMotion } from './motionEngine';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class ClassroomErrorBoundary extends Component<
  { children: ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected classroom connection error.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('ClassroomRuntime boundary caught error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      let friendly =
        'Unable to reach your Firebase classroom database. Make sure Firestore is enabled and the latest security rules are published in Firebase Console.';
      if (this.state.message.includes('permission-denied') || this.state.message.includes('Missing or insufficient permissions')) {
        friendly =
          'Firestore blocked this request due to security rules. Please publish the latest firestore.rules in your Firebase Console, then reload.';
      }
      return (
        <div
          role="alert"
          className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-slate-950/90 backdrop-blur-md"
        >
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-700/25 p-6 shadow-2xl space-y-4 text-center">
            <h2 className="font-heading-hero text-lg font-extrabold text-slate-900 dark:text-white">
              Classroom Connection Interrupted
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {friendly}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white text-xs sm:text-sm font-bold cursor-pointer"
            >
              Reload Studio
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const STUDIO_ICONS = {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Bot,
  Camera,
  Check,
  CheckCircle,
  CheckCircle2,
  ChevronDown,
  Circle,
  Clapperboard,
  Code,
  Columns,
  Compass,
  Copy,
  Download,
  Eye,
  FileDown,
  FileUp,
  Film,
  FolderCheck,
  Gauge,
  Link2,
  MessageSquareLock,
  MessageSquareText,
  Mic,
  Plus,
  PlusCircle,
  Printer,
  RefreshCw,
  RotateCcw,
  Share2,
  Sliders,
  Sparkles,
  Terminal,
  Wand2,
  X,
};

declare global {
  interface Window {
    lucide?: {
      createIcons: (options?: { root?: Element | Document | null }) => void;
    };
  }
}

// Expose tree-shaken local Lucide icons and Framer Motion controller globally
window.lucide = {
  createIcons: (options?: { root?: Element | Document | null }) => {
    if (options?.root && options.root instanceof Element) {
      createIcons({ icons: STUDIO_ICONS, root: options.root });
    } else {
      createIcons({ icons: STUDIO_ICONS });
    }
  },
};

window.studioMotion = studioMotion;

// Register PWA service worker in production; clear any stale dev SW so HTML never desyncs in preview
if (import.meta.env.DEV && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  navigator.serviceWorker
    .getRegistrations()
    .then((registrations) => {
      registrations.forEach((registration) => {
        registration.unregister();
      });
    })
    .catch(() => {
      // Ignore SW cleanup errors in restricted iframe sandboxes
    });
} else {
  try {
    registerSW({ immediate: true });
  } catch {
    // Ignore SW registration errors in restricted iframe sandboxes
  }
}

function mountStudioComponents() {
  window.lucide?.createIcons();

  const headerRoot = document.getElementById('studio-header-root');
  if (headerRoot) {
    createRoot(headerRoot).render(<StudioHeader />);
  }

  const overlaysRoot = document.getElementById('studio-overlays-root');
  if (overlaysRoot) {
    createRoot(overlaysRoot).render(<StudioOverlays />);
  }

  const classroomRoot = document.getElementById('studio-classroom-root');
  if (classroomRoot) {
    createRoot(classroomRoot).render(
      <ClassroomErrorBoundary>
        <ClassroomRuntime />
      </ClassroomErrorBoundary>
    );
  }

  studioMotion.initTactileMotion();
  studioMotion.initCollapsibleMotion();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mountStudioComponents, { once: true });
} else {
  mountStudioComponents();
}
