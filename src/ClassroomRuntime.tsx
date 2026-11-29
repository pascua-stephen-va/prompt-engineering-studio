import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  isAllowedStudentEmail,
  isInstructorEmail,
  OperationType,
} from './firebase';
import {
  applyNewClassCodeToExpiredStudent,
  fetchStudentProgress,
  lookupClassCode,
  registerStudentEnrollment,
  syncStudentProgressToCloud,
} from './classroomService';
import {
  type ClassAnnouncementDoc,
  type ClassCodeDoc,
  type EnrollmentDoc,
  formatRemainingTime,
  type StudioSessionPayload,
} from './classroomTypes';
import {
  AuthGateOverlay,
  ClassroomBanners,
  type GateScreenMode,
  SignOutConfirmModal,
} from './AuthGateOverlay';
import { InstructorPanelModal } from './InstructorPanelModal';
import { useOnlineStatus } from './usePWAInstall';

const STORAGE_PREFIX = 'prompt_studio_session_v1_';
const DEBOUNCE_MS = 5000;

declare global {
  interface Window {
    getStudioSessionSnapshot?: () => StudioSessionPayload | null;
  }
}

function getStorageKeyForUid(uid: string): string {
  return `${STORAGE_PREFIX}${uid}`;
}

function readLocalSession(uid: string): StudioSessionPayload | null {
  try {
    const raw = localStorage.getItem(getStorageKeyForUid(uid));
    if (!raw) return null;
    return JSON.parse(raw) as StudioSessionPayload;
  } catch {
    return null;
  }
}

function writeLocalSession(uid: string, payload: StudioSessionPayload) {
  try {
    localStorage.setItem(getStorageKeyForUid(uid), JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

function emitToast(message: string) {
  window.dispatchEvent(new CustomEvent('studio:toast', { detail: { message } }));
}

export const ClassroomRuntime: React.FC = () => {
  const isOnline = useOnlineStatus();

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [enrollment, setEnrollment] = useState<EnrollmentDoc | null>(null);
  const [enrollmentLoaded, setEnrollmentLoaded] = useState(false);
  const [validatedCodeDoc, setValidatedCodeDoc] = useState<ClassCodeDoc | null>(null);

  const [announcement, setAnnouncement] = useState<ClassAnnouncementDoc | null>(null);
  const [dismissedAnnKey, setDismissedAnnKey] = useState<string | null>(null);
  const [duplicateTab, setDuplicateTab] = useState(false);

  const [instructorOpen, setInstructorOpen] = useState(false);
  const [signOutOpen, setSignOutOpen] = useState(false);
  const [flushingSignOut, setFlushingSignOut] = useState(false);
  const [hasPendingSync, setHasPendingSync] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [initialUrlCode] = useState(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return (params.get('code') || '').trim().toUpperCase();
    } catch {
      return '';
    }
  });

  // Mutable refs for Spark-optimized debounced syncing & passive metrics
  const enrollmentRef = useRef<EnrollmentDoc | null>(null);
  const userRef = useRef<User | null>(null);
  const hydratedUidRef = useRef<string | null>(null);
  const appliedResetVersionRef = useRef<number>(-1);
  const syncTimerRef = useRef<number | null>(null);
  const pendingPayloadRef = useRef<StudioSessionPayload | null>(null);
  const warned5MinRef = useRef<string | null>(null);
  const warned1MinRef = useRef<string | null>(null);

  const metricsRef = useRef({
    activeSeconds: 0,
    tabSwitches: 0,
    largePastes: 0,
  });

  useEffect(() => {
    enrollmentRef.current = enrollment;
  }, [enrollment]);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const isInstructor = Boolean(user?.emailVerified && isInstructorEmail(user.email));
  const isValidStudentEmail = Boolean(user?.emailVerified && isAllowedStudentEmail(user.email));

  // Determine current gate mode
  const computeGateMode = (): GateScreenMode => {
    if (!authReady) return 'loading';
    if (!user) return 'sign-in';
    if (isInstructor) return 'unlocked';
    if (!isValidStudentEmail) return 'domain-rejected';
    if (!enrollmentLoaded) return 'loading';
    if (!enrollment) {
      return validatedCodeDoc ? 'profile-lock' : 'class-code';
    }
    if (enrollment.blocked || enrollment.revoked) {
      return 'session-ended';
    }
    const startMs = enrollment.startsAt?.toMillis?.() ?? 0;
    const expMs = enrollment.expiresAt?.toMillis?.() ?? 0;
    if (nowMs < startMs) return 'session-upcoming';
    if (nowMs > expMs) return 'session-ended';
    return 'unlocked';
  };

  const gateMode = computeGateMode();
  const canEnterNewCode = Boolean(
    enrollment && !enrollment.blocked && !enrollment.revoked && nowMs > (enrollment.expiresAt?.toMillis?.() ?? 0)
  );
  const remainingMs =
    enrollment && !isInstructor
      ? Math.max(0, (enrollment.expiresAt?.toMillis?.() ?? 0) - nowMs)
      : null;

  // Flush pending progress to Firestore cleanly
  const flushProgressToCloud = useCallback(async (overridePayload?: StudioSessionPayload | null) => {
    if (syncTimerRef.current) {
      window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }

    const currentUser = userRef.current;
    const currentEnr = enrollmentRef.current;
    if (!currentUser || !currentEnr || isInstructorEmail(currentUser.email)) return;
    if (currentEnr.blocked || currentEnr.revoked) return;

    const now = Date.now();
    const startMs = currentEnr.startsAt?.toMillis?.() ?? 0;
    const expMs = currentEnr.expiresAt?.toMillis?.() ?? 0;
    if (now < startMs || now > expMs) return;

    const payload =
      overridePayload || pendingPayloadRef.current || window.getStudioSessionSnapshot?.() || null;
    if (!payload) return;

    const stamped: StudioSessionPayload = {
      ...payload,
      resetVersion: currentEnr.resetVersion || 0,
      clientUpdatedAtMs: now,
    };
    writeLocalSession(currentUser.uid, stamped);

    if (!navigator.onLine) {
      pendingPayloadRef.current = stamped;
      setHasPendingSync(true);
      return;
    }

    try {
      await syncStudentProgressToCloud({
        uid: currentUser.uid,
        session: stamped,
        enrollment: currentEnr,
        metrics: { ...metricsRef.current },
      });
      pendingPayloadRef.current = null;
      setHasPendingSync(false);
    } catch {
      pendingPayloadRef.current = stamped;
      setHasPendingSync(true);
    }
  }, []);

  // Reconnect auto-flush
  useEffect(() => {
    if (isOnline && hasPendingSync) {
      void flushProgressToCloud();
    }
  }, [isOnline, hasPendingSync, flushProgressToCloud]);

  // Listen to Firebase Auth state changes
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      setAuthError(null);

      if (!nextUser) {
        setEnrollment(null);
        setEnrollmentLoaded(false);
        setValidatedCodeDoc(null);
        setAnnouncement(null);
        setInstructorOpen(false);
        hydratedUidRef.current = null;
        appliedResetVersionRef.current = -1;
        pendingPayloadRef.current = null;
        setHasPendingSync(false);
        metricsRef.current = { activeSeconds: 0, tabSwitches: 0, largePastes: 0 };
        window.dispatchEvent(new CustomEvent('studio:clear-workspace'));
      }
    });
    return () => unsub();
  }, []);

  // Subscribe to student's enrollment doc + live announcements when authenticated
  useEffect(() => {
    if (!user || !user.emailVerified) return;

    // Instructor unlocks immediately and hydrates instructor's own per-UID localStorage
    if (isInstructorEmail(user.email)) {
      setEnrollmentLoaded(true);
      if (hydratedUidRef.current !== user.uid) {
        hydratedUidRef.current = user.uid;
        const local = readLocalSession(user.uid);
        window.dispatchEvent(
          new CustomEvent('studio:hydrate-session', {
            detail: { uid: user.uid, payload: local },
          })
        );
      }
      return;
    }

    if (!isAllowedStudentEmail(user.email)) {
      setEnrollmentLoaded(true);
      return;
    }

    setEnrollmentLoaded(false);
    const enrollmentPath = `enrollments/${user.uid}`;
    const unsubEnrollment = onSnapshot(
      doc(db, 'enrollments', user.uid),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as EnrollmentDoc;
          setEnrollment(data);
          setValidatedCodeDoc(null);
          metricsRef.current.activeSeconds = Math.max(
            metricsRef.current.activeSeconds,
            data.activeSeconds || 0
          );
          metricsRef.current.tabSwitches = Math.max(
            metricsRef.current.tabSwitches,
            data.tabSwitches || 0
          );
          metricsRef.current.largePastes = Math.max(
            metricsRef.current.largePastes,
            data.largePastes || 0
          );
        } else {
          setEnrollment(null);
        }
        setEnrollmentLoaded(true);
      },
      (error) => {
        setEnrollmentLoaded(true);
        handleFirestoreError(error, OperationType.GET, enrollmentPath);
      }
    );

    const annPath = 'class_announcements/active';
    const unsubAnn = onSnapshot(
      doc(db, 'class_announcements', 'active'),
      (snap) => {
        if (snap.exists()) {
          setAnnouncement(snap.data() as ClassAnnouncementDoc);
        } else {
          setAnnouncement(null);
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, annPath);
      }
    );

    return () => {
      unsubEnrollment();
      unsubAnn();
    };
  }, [user]);

  // Hydrate student progress using "cloud wins if newer" & respect instructor resetVersion
  useEffect(() => {
    if (!user || isInstructor || !enrollment) return;

    const currentResetVer = enrollment.resetVersion || 0;

    // Instructor triggered a reset while student was logged in or returning
    if (
      appliedResetVersionRef.current !== -1 &&
      currentResetVer > appliedResetVersionRef.current
    ) {
      appliedResetVersionRef.current = currentResetVer;
      try {
        localStorage.removeItem(getStorageKeyForUid(user.uid));
      } catch {
        // Ignore
      }
      pendingPayloadRef.current = null;
      setHasPendingSync(false);
      window.dispatchEvent(new CustomEvent('studio:clear-workspace'));
      window.dispatchEvent(
        new CustomEvent('studio:hydrate-session', {
          detail: { uid: user.uid, payload: null, resetVersion: currentResetVer },
        })
      );
      emitToast('Your instructor reset your workspace for a fresh start.');
      return;
    }

    if (hydratedUidRef.current === user.uid) return;
    hydratedUidRef.current = user.uid;
    appliedResetVersionRef.current = currentResetVer;

    void (async () => {
      const local = readLocalSession(user.uid);
      const localResetVer = local?.resetVersion ?? 0;

      // If local cache is from an older resetVersion, wipe it cleanly
      const validLocal = localResetVer < currentResetVer ? null : local;
      if (local && !validLocal) {
        try {
          localStorage.removeItem(getStorageKeyForUid(user.uid));
        } catch {
          // Ignore
        }
      }

      let cloud: Awaited<ReturnType<typeof fetchStudentProgress>> = null;
      try {
        cloud = await fetchStudentProgress(user.uid);
      } catch {
        cloud = null;
      }

      const validCloud =
        cloud && (cloud.resetVersion || 0) >= currentResetVer ? cloud : null;

      const cloudMs = validCloud?.updatedAt?.toMillis?.() ?? 0;
      const localMs = validLocal?.clientUpdatedAtMs ?? 0;

      let chosen: StudioSessionPayload | null = null;
      if (validCloud && cloudMs >= localMs) {
        chosen = {
          version: 1,
          activeTab: validCloud.activeTab,
          anatomy: validCloud.anatomy,
          task1: validCloud.task1,
          task2: validCloud.task2,
          task3: validCloud.task3,
          task7: validCloud.task7,
          taskChecks: validCloud.taskChecks,
          subChecks: validCloud.subChecks,
          resetVersion: currentResetVer,
          clientUpdatedAtMs: cloudMs,
        };
        writeLocalSession(user.uid, chosen);
      } else if (validLocal) {
        chosen = validLocal;
      }

      window.dispatchEvent(
        new CustomEvent('studio:hydrate-session', {
          detail: { uid: user.uid, payload: chosen, resetVersion: currentResetVer },
        })
      );
    })();
  }, [user, isInstructor, enrollment]);

  // 1-second live countdown clock + 5-min / 1-min warning toasts + active time counter
  useEffect(() => {
    const interval = window.setInterval(() => {
      const now = Date.now();
      setNowMs(now);

      const enr = enrollmentRef.current;
      if (!enr || isInstructorEmail(userRef.current?.email)) return;
      if (enr.blocked || enr.revoked) return;

      const startMs = enr.startsAt?.toMillis?.() ?? 0;
      const expMs = enr.expiresAt?.toMillis?.() ?? 0;
      if (now >= startMs && now <= expMs) {
        if (document.visibilityState === 'visible') {
          metricsRef.current.activeSeconds += 1;
        }
        const rem = expMs - now;
        const windowKey = `${enr.classCode}_${expMs}`;
        if (rem <= 5 * 60_000 && rem > 60_000 && warned5MinRef.current !== windowKey) {
          warned5MinRef.current = windowKey;
          emitToast('Heads up: 5 minutes remaining in your workshop session.');
        } else if (rem <= 60_000 && rem > 0 && warned1MinRef.current !== windowKey) {
          warned1MinRef.current = windowKey;
          emitToast('1 minute remaining — wrap up and copy any prompts you need.');
        }
      }
    }, 1000);
    return () => window.clearInterval(interval);
  }, []);

  // Passive activity metrics: tab switches & large pastes
  useEffect(() => {
    if (!user || isInstructor || gateMode !== 'unlocked') return;

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        metricsRef.current.tabSwitches += 1;
      }
    };
    const onPaste = (e: ClipboardEvent) => {
      const text = e.clipboardData?.getData('text') || '';
      if (text.length >= 150) {
        metricsRef.current.largePastes += 1;
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    document.addEventListener('paste', onPaste);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      document.removeEventListener('paste', onPaste);
    };
  }, [user, isInstructor, gateMode]);

  // Duplicate Tab Guard via BroadcastChannel (same student UID in two tabs)
  useEffect(() => {
    if (!user || isInstructor || typeof BroadcastChannel === 'undefined') return;
    const tabId = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const channel = new BroadcastChannel(`prompt-studio-tab-guard-${user.uid}`);

    const onMsg = (ev: MessageEvent) => {
      const data = ev.data as { type?: string; tabId?: string } | null;
      if (!data || data.tabId === tabId) return;
      if (data.type === 'ping') {
        setDuplicateTab(true);
        channel.postMessage({ type: 'pong', tabId });
      } else if (data.type === 'pong') {
        setDuplicateTab(true);
      }
    };
    channel.addEventListener('message', onMsg);
    channel.postMessage({ type: 'ping', tabId });

    return () => {
      channel.removeEventListener('message', onMsg);
      channel.close();
    };
  }, [user, isInstructor]);

  // Listen to dirty workspace events from index.html (5s debounce or immediate on checkbox/submit)
  useEffect(() => {
    const onDirty = (e: Event) => {
      const detail = (e as CustomEvent<{ payload?: StudioSessionPayload; immediate?: boolean }>).detail;
      const currentUser = userRef.current;
      if (!currentUser || !detail?.payload) return;

      const stamped: StudioSessionPayload = {
        ...detail.payload,
        resetVersion: enrollmentRef.current?.resetVersion || 0,
        clientUpdatedAtMs: Date.now(),
      };
      writeLocalSession(currentUser.uid, stamped);

      // Instructor only uses localStorage (no student_progress write needed)
      if (isInstructorEmail(currentUser.email)) return;

      pendingPayloadRef.current = stamped;
      if (detail.immediate) {
        void flushProgressToCloud(stamped);
        return;
      }

      if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = window.setTimeout(() => {
        void flushProgressToCloud();
      }, DEBOUNCE_MS);
    };

    const onOpenInstructor = () => {
      if (isInstructorEmail(userRef.current?.email)) {
        setInstructorOpen(true);
      }
    };

    const onRequestSignOut = () => {
      setSignOutOpen(true);
    };

    window.addEventListener('studio:session-dirty', onDirty);
    window.addEventListener('studio:open-instructor', onOpenInstructor);
    window.addEventListener('studio:request-signout', onRequestSignOut);

    return () => {
      window.removeEventListener('studio:session-dirty', onDirty);
      window.removeEventListener('studio:open-instructor', onOpenInstructor);
      window.removeEventListener('studio:request-signout', onRequestSignOut);
      if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
    };
  }, [flushProgressToCloud]);

  // Broadcast auth & timer status to StudioHeader
  useEffect(() => {
    const timerLabel =
      !isInstructor && gateMode === 'unlocked' && remainingMs !== null
        ? formatRemainingTime(remainingMs)
        : null;
    const timerUrgency =
      remainingMs === null
        ? 'normal'
        : remainingMs <= 60_000
          ? 'critical'
          : remainingMs <= 5 * 60_000
            ? 'warning'
            : 'normal';

    window.dispatchEvent(
      new CustomEvent('studio:auth-state', {
        detail: {
          signedIn: Boolean(user),
          uid: user?.uid || null,
          email: user?.email || null,
          isInstructor,
          studentName: enrollment?.fullName || null,
          batchNumber: enrollment?.batchNumber || null,
          timerLabel,
          timerUrgency,
        },
      })
    );
  }, [user, isInstructor, enrollment, gateMode, remainingMs]);

  // Handlers for AuthGateOverlay
  const handleGoogleSignIn = async () => {
    setAuthError(null);
    await signInWithPopup(auth, googleProvider);
  };

  const validateCodeAndReturnDoc = async (
    rawCode: string
  ): Promise<{ doc: ClassCodeDoc | null; error: string | null }> => {
    try {
      const codeDoc = await lookupClassCode(rawCode);
      if (!codeDoc) {
        return { doc: null, error: 'Class code not found. Check the spelling and try again.' };
      }
      if (codeDoc.revoked || codeDoc.archived) {
        return { doc: null, error: 'This class code is no longer active.' };
      }
      const now = Date.now();
      if (now > codeDoc.expiresAt.toMillis()) {
        return { doc: null, error: 'This class code has already expired.' };
      }
      if (now < codeDoc.startsAt.toMillis()) {
        return {
          doc: null,
          error: `This class code opens on ${codeDoc.startsAt.toDate().toLocaleString()}.`,
        };
      }
      return { doc: codeDoc, error: null };
    } catch {
      return {
        doc: null,
        error: 'Unable to verify the class code right now. Confirm Firestore rules are published.',
      };
    }
  };

  const handleValidateInitialCode = async (rawCode: string): Promise<string | null> => {
    const { doc: codeDoc, error } = await validateCodeAndReturnDoc(rawCode);
    if (error || !codeDoc) return error || 'Invalid code.';
    setValidatedCodeDoc(codeDoc);
    // Clean ?code= from URL cleanly once validated
    if (window.location.search.includes('code=') && window.history.replaceState) {
      window.history.replaceState(null, '', window.location.pathname + window.location.hash);
    }
    return null;
  };

  const handleSubmitProfile = async (profile: {
    firstName: string;
    middleName: string;
    noMiddleName: boolean;
    lastName: string;
  }): Promise<string | null> => {
    if (!user || !user.email || !validatedCodeDoc) return 'Session expired—please reload.';
    try {
      const result = await registerStudentEnrollment({
        uid: user.uid,
        email: user.email,
        firstName: profile.firstName,
        middleName: profile.middleName,
        noMiddleName: profile.noMiddleName,
        lastName: profile.lastName,
        classCodeDoc: validatedCodeDoc,
      });
      if (result.status === 'registered') {
        emitToast(`Welcome, ${profile.firstName}! Joined ${validatedCodeDoc.batchNumber}.`);
      }
      return null;
    } catch {
      return 'Registration could not be completed. Please try again or check with your instructor.';
    }
  };

  const handleApplyNewCode = async (rawCode: string): Promise<string | null> => {
    if (!user) return 'Please sign in again.';
    const { doc: codeDoc, error } = await validateCodeAndReturnDoc(rawCode);
    if (error || !codeDoc) return error || 'Invalid code.';
    try {
      await applyNewClassCodeToExpiredStudent(user.uid, codeDoc);
      emitToast(`Unlocked session with ${codeDoc.code} (${codeDoc.batchNumber})!`);
      return null;
    } catch {
      return 'Could not apply the new class code. Please check with your instructor.';
    }
  };

  const handleConfirmSignOut = async () => {
    setFlushingSignOut(true);
    try {
      await flushProgressToCloud();
    } catch {
      // Proceed with sign-out even if offline
    }
    try {
      await signOut(auth);
    } finally {
      setFlushingSignOut(false);
      setSignOutOpen(false);
      window.dispatchEvent(new CustomEvent('studio:clear-workspace'));
    }
  };

  const handleImmediateSignOut = async () => {
    await signOut(auth);
    window.dispatchEvent(new CustomEvent('studio:clear-workspace'));
  };

  const matchingAnnouncement =
    announcement?.active &&
    (announcement.targetBatch === 'ALL' ||
      isInstructor ||
      announcement.targetBatch === enrollment?.batchNumber)
      ? announcement
      : null;

  return (
    <>
      {gateMode === 'unlocked' && (
        <ClassroomBanners
          announcement={matchingAnnouncement}
          dismissedKey={dismissedAnnKey}
          onDismissAnnouncement={(k) => setDismissedAnnKey(k)}
          duplicateTabDetected={duplicateTab}
          onDismissDuplicateWarning={() => setDuplicateTab(false)}
          isOffline={!isOnline}
          hasPendingSync={hasPendingSync}
        />
      )}

      <AuthGateOverlay
        mode={gateMode}
        userEmail={user?.email || null}
        authError={authError}
        initialCode={initialUrlCode}
        validatedCodeDoc={validatedCodeDoc}
        canEnterNewCode={canEnterNewCode}
        upcomingStartsAt={enrollment?.startsAt?.toDate?.() || null}
        onGoogleSignIn={handleGoogleSignIn}
        onValidateCode={handleValidateInitialCode}
        onSubmitProfile={handleSubmitProfile}
        onApplyNewCode={handleApplyNewCode}
        onRequestSignOut={() => setSignOutOpen(true)}
        onImmediateSignOut={handleImmediateSignOut}
      />

      <SignOutConfirmModal
        open={signOutOpen}
        email={user?.email || null}
        flushing={flushingSignOut}
        onCancel={() => setSignOutOpen(false)}
        onConfirm={handleConfirmSignOut}
      />

      {isInstructor && (
        <InstructorPanelModal open={instructorOpen} onClose={() => setInstructorOpen(false)} />
      )}
    </>
  );
};
