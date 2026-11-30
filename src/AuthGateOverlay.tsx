import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import {
  AlertTriangle,
  Clock,
  Info,
  KeyRound,
  LogOut,
  Megaphone,
  ShieldCheck,
  UserCheck,
  WifiOff,
  X,
} from 'lucide-react';
import type { ClassAnnouncementDoc, ClassCodeDoc } from './classroomTypes';

export type GateScreenMode =
  | 'loading'
  | 'sign-in'
  | 'domain-rejected'
  | 'class-code'
  | 'profile-lock'
  | 'session-upcoming'
  | 'session-ended'
  | 'unlocked';

interface AuthGateOverlayProps {
  mode: GateScreenMode;
  userEmail: string | null;
  authError: string | null;
  initialCode: string;
  validatedCodeDoc: ClassCodeDoc | null;
  canEnterNewCode: boolean;
  upcomingStartsAt: Date | null;
  onGoogleSignIn: () => Promise<void>;
  onValidateCode: (code: string) => Promise<string | null>;
  onSubmitProfile: (profile: {
    firstName: string;
    middleName: string;
    noMiddleName: boolean;
    lastName: string;
  }) => Promise<string | null>;
  onApplyNewCode: (code: string) => Promise<string | null>;
  onRequestSignOut: () => void;
  onImmediateSignOut: () => Promise<void>;
}

const MODAL_SPRING = { type: 'spring' as const, stiffness: 360, damping: 28, mass: 0.8 };

export const AuthGateOverlay: React.FC<AuthGateOverlayProps> = ({
  mode,
  userEmail,
  authError,
  initialCode,
  validatedCodeDoc,
  canEnterNewCode,
  upcomingStartsAt,
  onGoogleSignIn,
  onValidateCode,
  onSubmitProfile,
  onApplyNewCode,
  onRequestSignOut,
  onImmediateSignOut,
}) => {
  const [busy, setBusy] = useState(false);
  const [codeInput, setCodeInput] = useState(initialCode);
  const [formError, setFormError] = useState<string | null>(null);
  const [showNewCodeBox, setShowNewCodeBox] = useState(false);
  const [newCodeInput, setNewCodeInput] = useState('');

  // Profile fields
  const [firstName, setFirstName] = useState('');
  const [middleName, setMiddleName] = useState('');
  const [noMiddleName, setNoMiddleName] = useState(false);
  const [lastName, setLastName] = useState('');

  useEffect(() => {
    if (initialCode && !codeInput) {
      setCodeInput(initialCode);
    }
  }, [initialCode]);

  useEffect(() => {
    setFormError(null);
    setBusy(false);
  }, [mode]);

  if (mode === 'unlocked') return null;

  const handleSignIn = async () => {
    setBusy(true);
    setFormError(null);
    try {
      await onGoogleSignIn();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to sign in with Google.');
    } finally {
      setBusy(false);
    }
  };

  const handleCodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!codeInput.trim()) {
      setFormError('Please enter your class access code.');
      return;
    }
    setBusy(true);
    setFormError(null);
    const err = await onValidateCode(codeInput);
    if (err) setFormError(err);
    setBusy(false);
  };

  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firstName.trim() || !lastName.trim()) {
      setFormError('Please enter your first name and last name.');
      return;
    }
    if (!noMiddleName && !middleName.trim()) {
      setFormError('Enter your middle name or check "No middle name".');
      return;
    }
    setBusy(true);
    setFormError(null);
    const err = await onSubmitProfile({
      firstName: firstName.trim(),
      middleName: noMiddleName ? '' : middleName.trim(),
      noMiddleName,
      lastName: lastName.trim(),
    });
    if (err) setFormError(err);
    setBusy(false);
  };

  const handleNewCodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCodeInput.trim()) {
      setFormError('Enter a valid class access code.');
      return;
    }
    setBusy(true);
    setFormError(null);
    const err = await onApplyNewCode(newCodeInput);
    if (err) setFormError(err);
    else {
      setShowNewCodeBox(false);
      setNewCodeInput('');
    }
    setBusy(false);
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="fixed inset-0 z-[70] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
        <AnimatePresence mode="wait">
          <motion.div
            key={mode}
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -8 }}
            transition={MODAL_SPRING}
            className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/70 shadow-2xl p-6 sm:p-8 space-y-5 text-slate-900 dark:text-slate-100"
          >
            {/* Brand Header */}
            <div className="flex items-center gap-3">
              <img
                src="./apple-touch-icon.png"
                alt="Prompt Engineering Studio"
                className="w-11 h-11 rounded-2xl shadow-md shrink-0"
              />
              <div>
                <h1 className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white leading-tight">
                  Prompt Engineering Studio
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                  Class Access Verification
                </p>
              </div>
            </div>

            {mode === 'loading' && (
              <div className="py-6 text-center space-y-3">
                <div className="w-8 h-8 mx-auto rounded-full border-2 border-indigo-500 border-t-transparent animate-spin" />
                <p className="text-sm text-slate-600 dark:text-slate-300 font-medium">
                  Checking your session...
                </p>
              </div>
            )}

            {mode === 'sign-in' && (
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
                    Sign in to access your class
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    Verify your cohort enrollment to unlock your assigned tasks
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-blue-50/90 dark:bg-[#0C1830] border border-blue-500/35 space-y-2">
                  <div className="flex items-center gap-2 text-blue-900 dark:text-blue-100 font-bold text-sm">
                    <Info className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0" />
                    <span>Virtual Assistant Google Accounts Only</span>
                  </div>
                  <p className="text-xs sm:text-[13px] text-blue-900/90 dark:text-blue-200/85 leading-relaxed">
                    Please sign in using your official{' '}
                    <strong className="text-blue-950 dark:text-blue-100">
                      Virtual Assistant Google Account (@gmail.com only)
                    </strong>
                    . Other email domains and personal duplicate accounts are not permitted.
                  </p>
                </div>

                {(authError || formError) && (
                  <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 font-medium">
                    {formError || authError}
                  </div>
                )}

                <motion.button
                  type="button"
                  whileHover={{ scale: 1.01 }}
                  whileTap={{ scale: 0.98 }}
                  disabled={busy}
                  onClick={handleSignIn}
                  className="w-full py-3.5 px-5 rounded-full bg-white hover:bg-slate-50 text-slate-900 border border-slate-200/90 dark:border-transparent font-bold text-sm flex items-center justify-center gap-3 shadow-md cursor-pointer disabled:opacity-60"
                >
                  <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.27 14.29A7.12 7.12 0 0 1 4.9 12c0-.8.14-1.57.37-2.29V6.62H1.29A11.99 11.99 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l3.98-3.09z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                    />
                  </svg>
                  <span>{busy ? 'Signing in...' : 'Continue with Google'}</span>
                </motion.button>
              </div>
            )}

            {mode === 'domain-rejected' && (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 space-y-1.5">
                  <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400 font-bold text-sm">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Gmail Account Required</span>
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                    You signed in with <strong>{userEmail}</strong>. Student sessions require a verified <strong>@gmail.com</strong> account.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onImmediateSignOut}
                  className="w-full py-2.5 px-4 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm flex items-center justify-center gap-2"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Switch Google Account</span>
                </button>
              </div>
            )}

            {mode === 'class-code' && (
              <form onSubmit={handleCodeSubmit} className="space-y-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400 text-xs font-extrabold uppercase tracking-wider">
                    <KeyRound className="w-4 h-4" />
                    <span>Step 1 of 2 · Class Access Code</span>
                  </div>
                  <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
                    Enter your class code
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Signed in as <strong>{userEmail}</strong>
                  </p>
                </div>

                <div>
                  <label htmlFor="gate-class-code" className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-400 mb-1.5">
                    Class Access Code
                  </label>
                  <input
                    id="gate-class-code"
                    type="text"
                    value={codeInput}
                    onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                    placeholder="e.g. BATCH101-AV3M"
                    autoFocus
                    className="w-full px-4 py-3 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-300/70 dark:border-slate-700 font-mono text-sm font-bold tracking-wider uppercase text-slate-900 dark:text-white"
                  />
                </div>

                {formError && (
                  <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 font-medium">
                    {formError}
                  </div>
                )}

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="submit"
                    disabled={busy}
                    className="flex-1 py-2.5 px-4 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm disabled:opacity-60"
                  >
                    {busy ? 'Checking...' : 'Continue'}
                  </button>
                  <button
                    type="button"
                    onClick={onImmediateSignOut}
                    className="py-2.5 px-3.5 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs"
                  >
                    Sign Out
                  </button>
                </div>
              </form>
            )}

            {mode === 'profile-lock' && validatedCodeDoc && (
              <form onSubmit={handleProfileSubmit} className="space-y-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-teal-600 dark:text-teal-400 text-xs font-extrabold uppercase tracking-wider">
                    <UserCheck className="w-4 h-4" />
                    <span>Step 2 of 2 · One-Time Registration</span>
                  </div>
                  <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
                    Confirm your student name
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Joining <strong>{validatedCodeDoc.batchNumber}</strong> ({validatedCodeDoc.code}). Your name and batch will be permanently locked to this account.
                  </p>
                </div>

                <div className="space-y-3">
                  <div>
                    <label htmlFor="reg-first-name" className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                      First Name
                    </label>
                    <input
                      id="reg-first-name"
                      type="text"
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      maxLength={80}
                      required
                      placeholder="e.g. Juan"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-300/70 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label htmlFor="reg-middle-name" className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-400">
                        Middle Name
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={noMiddleName}
                          onChange={(e) => {
                            setNoMiddleName(e.target.checked);
                            if (e.target.checked) setMiddleName('');
                          }}
                          className="rounded text-indigo-600 focus:ring-indigo-500"
                        />
                        <span>No middle name</span>
                      </label>
                    </div>
                    <input
                      id="reg-middle-name"
                      type="text"
                      value={middleName}
                      onChange={(e) => setMiddleName(e.target.value)}
                      disabled={noMiddleName}
                      maxLength={80}
                      placeholder={noMiddleName ? 'Not applicable' : 'e.g. Santos'}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-300/70 dark:border-slate-700 text-sm text-slate-900 dark:text-white disabled:opacity-50"
                    />
                  </div>

                  <div>
                    <label htmlFor="reg-last-name" className="block text-xs font-bold uppercase text-slate-600 dark:text-slate-400 mb-1">
                      Last Name
                    </label>
                    <input
                      id="reg-last-name"
                      type="text"
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      maxLength={80}
                      required
                      placeholder="e.g. Dela Cruz"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-300/70 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Double-check your spelling—your full name and batch are locked after registration. Only one account per student is permitted in a batch.
                  </span>
                </div>

                {formError && (
                  <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 font-medium">
                    {formError}
                  </div>
                )}

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="submit"
                    disabled={busy}
                    className="flex-1 py-2.5 px-4 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm disabled:opacity-60"
                  >
                    {busy ? 'Registering...' : 'Lock Profile & Enter Studio'}
                  </button>
                  <button
                    type="button"
                    onClick={onImmediateSignOut}
                    className="py-2.5 px-3.5 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            {mode === 'session-upcoming' && (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-indigo-500/10 border border-indigo-500/25 space-y-2">
                  <div className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400 font-bold text-sm">
                    <Clock className="w-4 h-4" />
                    <span>Session Has Not Started Yet</span>
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                    Your workshop session is scheduled to open at{' '}
                    <strong>{upcomingStartsAt ? upcomingStartsAt.toLocaleString() : 'the scheduled time'}</strong>.
                    This page will unlock automatically once the session begins.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onRequestSignOut}
                  className="w-full py-2.5 px-4 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-sm"
                >
                  Sign Out
                </button>
              </div>
            )}

            {mode === 'session-ended' && (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 space-y-2">
                  <div className="flex items-center gap-2 text-slate-800 dark:text-slate-100 font-extrabold text-base">
                    <Clock className="w-4 h-4 text-amber-500" />
                    <span>Session Time Has Ended</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    Your access window for this workshop session is currently closed. Please check with your instructor if you need additional time or a new class code.
                  </p>
                </div>

                {canEnterNewCode && !showNewCodeBox && (
                  <button
                    type="button"
                    onClick={() => setShowNewCodeBox(true)}
                    className="w-full py-2.5 px-4 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm flex items-center justify-center gap-2"
                  >
                    <KeyRound className="w-4 h-4" />
                    <span>Enter New Class Code</span>
                  </button>
                )}

                {canEnterNewCode && showNewCodeBox && (
                  <form onSubmit={handleNewCodeSubmit} className="space-y-3">
                    <input
                      type="text"
                      value={newCodeInput}
                      onChange={(e) => setNewCodeInput(e.target.value.toUpperCase())}
                      placeholder="Enter new class code"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-300/70 dark:border-slate-700 font-mono text-sm font-bold uppercase text-slate-900 dark:text-white"
                    />
                    {formError && (
                      <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 font-medium">
                        {formError}
                      </div>
                    )}
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        disabled={busy}
                        className="flex-1 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs disabled:opacity-60"
                      >
                        {busy ? 'Applying...' : 'Unlock Session'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowNewCodeBox(false);
                          setFormError(null);
                        }}
                        className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold text-xs"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}

                <button
                  type="button"
                  onClick={onRequestSignOut}
                  className="w-full py-2.5 px-4 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-sm flex items-center justify-center gap-2"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Sign Out</span>
                </button>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
};

interface SignOutModalProps {
  open: boolean;
  email: string | null;
  flushing: boolean;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}

export const SignOutConfirmModal: React.FC<SignOutModalProps> = ({
  open,
  email,
  flushing,
  onCancel,
  onConfirm,
}) => (
  <MotionConfig reducedMotion="user">
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[80] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={onCancel}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 10 }}
            transition={MODAL_SPRING}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
                  Sign out of Studio?
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Signed in as <strong>{email}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={onCancel}
                aria-label="Close sign out dialog"
                className="p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Your latest workspace changes will be saved to the cloud before signing out, and local session data will be cleared for the next account.
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onCancel}
                disabled={flushing}
                className="px-4 py-2 rounded-full text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={onConfirm}
                disabled={flushing}
                className="px-4 py-2 rounded-full text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white flex items-center gap-1.5 disabled:opacity-60"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{flushing ? 'Saving & Signing Out...' : 'Save & Sign Out'}</span>
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  </MotionConfig>
);

interface ClassroomBannersProps {
  announcement: ClassAnnouncementDoc | null;
  dismissedKey: string | null;
  onDismissAnnouncement: (key: string) => void;
  duplicateTabDetected: boolean;
  onDismissDuplicateWarning: () => void;
  isOffline: boolean;
  hasPendingSync: boolean;
}

export const ClassroomBanners: React.FC<ClassroomBannersProps> = ({
  announcement,
  dismissedKey,
  onDismissAnnouncement,
  duplicateTabDetected,
  onDismissDuplicateWarning,
  isOffline,
  hasPendingSync,
}) => {
  const annKey = announcement?.updatedAt?.toMillis?.()
    ? `${announcement.updatedAt.toMillis()}_${announcement.message}`
    : announcement?.message || '';
  const showAnnouncement = Boolean(announcement?.active && announcement.message && dismissedKey !== annKey);

  return (
    <MotionConfig reducedMotion="user">
      <div className="fixed top-[68px] left-0 right-0 z-30 pointer-events-none px-4 flex flex-col items-center gap-2">
        <AnimatePresence>
          {showAnnouncement && announcement && (
            <motion.div
              key="live-broadcast"
              initial={{ opacity: 0, y: -12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.98 }}
              transition={MODAL_SPRING}
              className="pointer-events-auto w-full max-w-3xl rounded-2xl bg-indigo-600 text-white shadow-xl border border-indigo-400/40 px-4 py-2.5 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Megaphone className="w-4 h-4 shrink-0 text-amber-300" />
                <span className="text-xs sm:text-sm font-semibold truncate sm:whitespace-normal">
                  {announcement.message}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onDismissAnnouncement(annKey)}
                aria-label="Dismiss announcement"
                className="p-1 rounded-full hover:bg-white/15 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </motion.div>
          )}

          {duplicateTabDetected && (
            <motion.div
              key="duplicate-tab"
              initial={{ opacity: 0, y: -12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.98 }}
              transition={MODAL_SPRING}
              className="pointer-events-auto w-full max-w-3xl rounded-2xl bg-amber-500 text-slate-950 shadow-xl border border-amber-300 px-4 py-2 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2 min-w-0 text-xs font-bold">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  This account is open in another browser tab. Close extra tabs to keep your cloud progress cleanly synced.
                </span>
              </div>
              <button
                type="button"
                onClick={onDismissDuplicateWarning}
                aria-label="Dismiss duplicate tab warning"
                className="p-1 rounded-full hover:bg-black/10 shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          )}

          {(isOffline || hasPendingSync) && (
            <motion.div
              key="offline-sync"
              initial={{ opacity: 0, y: -12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.98 }}
              transition={MODAL_SPRING}
              className="pointer-events-auto rounded-full bg-slate-900 dark:bg-slate-800 text-amber-300 shadow-lg border border-amber-400/35 px-4 py-1.5 flex items-center gap-2 text-xs font-bold"
            >
              <WifiOff className="w-3.5 h-3.5 shrink-0" />
              <span>
                {isOffline
                  ? 'Offline — changes saved locally and queued for cloud sync'
                  : 'Reconnected — syncing queued progress to cloud...'}
              </span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
};
