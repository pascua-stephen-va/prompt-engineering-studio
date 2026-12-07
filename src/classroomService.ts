import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, INSTRUCTOR_EMAIL, OperationType } from './firebase';
import {
  buildFullName,
  buildIdentityKey,
  type ClassAnnouncementDoc,
  type ClassCodeDoc,
  computeEnrollmentStatus,
  computeTask1StrengthScore,
  type EnrollmentDoc,
  formatDurationShort,
  generateClassCode,
  sanitizeCsvCell,
  type StudentProgressDoc,
  type StudioSessionPayload,
} from './classroomTypes';

const ALLOWED_TABS = new Set(['lesson', 'tasks-1-3', 'tasks-4-7']);

function trimStr(val: unknown, max: number): string {
  return String(val ?? '').trim().slice(0, max);
}

function sanitizeTaskChecks(raw: Record<string, boolean> | undefined): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (let i = 1; i <= 7; i++) {
    const key = `task${i}`;
    out[key] = Boolean(raw?.[key]);
  }
  return out;
}

function sanitizeSubChecks(raw: Record<string, boolean> | undefined): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (let i = 1; i <= 5; i++) {
    out[`t5-frame-${i}`] = Boolean(raw?.[`t5-frame-${i}`]);
    out[`t6-clip-${i}`] = Boolean(raw?.[`t6-clip-${i}`]);
  }
  return out;
}

function sanitizeProgressPayload(
  uid: string,
  session: StudioSessionPayload,
  resetVersion: number
) {
  const activeTab = ALLOWED_TABS.has(session.activeTab) ? session.activeTab : 'lesson';
  const taskChecks = sanitizeTaskChecks(session.taskChecks);
  const subChecks = sanitizeSubChecks(session.subChecks);
  const gender = ['male', 'female', 'neutral'].includes(session.task1?.subjectGender)
    ? session.task1.subjectGender
    : 'neutral';

  return {
    uid,
    activeTab,
    anatomy: {
      persona: trimStr(session.anatomy?.persona, 500),
      task: trimStr(session.anatomy?.task, 500),
      limits: trimStr(session.anatomy?.limits, 500),
      format: trimStr(session.anatomy?.format, 500),
    },
    task1: {
      subject: trimStr(session.task1?.subject, 400),
      setting: trimStr(session.task1?.setting, 400),
      subjectGender: gender,
      style: trimStr(session.task1?.style, 60),
      palette: trimStr(session.task1?.palette, 60),
      paletteOverride: Boolean(session.task1?.paletteOverride),
      lighting: trimStr(session.task1?.lighting, 60),
      lens: trimStr(session.task1?.lens, 60),
      accent: trimStr(session.task1?.accent, 100),
    },
    task2: {
      mandatoryDisabled: (session.task2?.mandatoryDisabled || []).slice(0, 20).map((s) => trimStr(s, 80)),
      autoMirrorDisabled: (session.task2?.autoMirrorDisabled || []).slice(0, 40).map((s) => trimStr(s, 80)),
      manualExtras: (session.task2?.manualExtras || []).slice(0, 40).map((s) => trimStr(s, 80)),
    },
    task3: {
      hookStyle: trimStr(session.task3?.hookStyle, 120),
      tone: trimStr(session.task3?.tone, 120),
      storyDirection: trimStr(session.task3?.storyDirection, 500),
      isCustomPrompt: Boolean(session.task3?.isCustomPrompt),
      sceneDurations: Array.from({ length: 5 }, (_, idx) => {
        const val = Array.isArray(session.task3?.sceneDurations) ? Number(session.task3.sceneDurations[idx]) : 10;
        return val === 6 ? 6 : 10;
      }),
    },
    task7: {
      activeVoice: trimStr(session.task7?.activeVoice, 80),
      activeSpeed: trimStr(session.task7?.activeSpeed, 20),
    },
    taskChecks,
    subChecks,
    resetVersion: Math.max(0, Math.floor(resetVersion || 0)),
    updatedAt: serverTimestamp(),
  };
}

// --- STUDENT CLASS CODE & REGISTRATION ---

export async function lookupClassCode(rawCode: string): Promise<ClassCodeDoc | null> {
  const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (code.length < 4 || code.length > 32) return null;
  const path = `class_codes/${code}`;
  try {
    const snap = await getDoc(doc(db, 'class_codes', code));
    if (!snap.exists()) return null;
    return snap.data() as ClassCodeDoc;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function registerStudentEnrollment(params: {
  uid: string;
  email: string;
  firstName: string;
  middleName: string;
  noMiddleName: boolean;
  lastName: string;
  classCodeDoc: ClassCodeDoc;
}): Promise<{ status: 'registered' | 'duplicate_blocked'; enrollment: Partial<EnrollmentDoc> }> {
  const firstName = trimStr(params.firstName, 80);
  const middleName = params.noMiddleName ? '' : trimStr(params.middleName, 80);
  const lastName = trimStr(params.lastName, 80);
  const fullName = buildFullName(firstName, middleName, params.noMiddleName, lastName);
  const identityKey = buildIdentityKey(
    params.classCodeDoc.batchNumber,
    firstName,
    middleName,
    lastName
  );

  // Check if identity already exists in this batch
  const identityPath = `student_identities/${identityKey}`;
  let existingIdentityUid: string | null = null;
  try {
    const idSnap = await getDoc(doc(db, 'student_identities', identityKey));
    if (idSnap.exists()) {
      existingIdentityUid = (idSnap.data() as { uid?: string }).uid || 'other';
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, identityPath);
  }

  const isDuplicate = Boolean(existingIdentityUid && existingIdentityUid !== params.uid);

  const emptyChecks = sanitizeTaskChecks(undefined);
  const baseEnrollment = {
    uid: params.uid,
    email: trimStr(params.email, 160),
    firstName,
    middleName,
    noMiddleName: params.noMiddleName,
    lastName,
    fullName,
    identityKey,
    batchNumber: params.classCodeDoc.batchNumber,
    classCode: params.classCodeDoc.code,
    startsAt: params.classCodeDoc.startsAt,
    expiresAt: params.classCodeDoc.expiresAt,
    blocked: isDuplicate,
    revoked: false,
    flagged: isDuplicate,
    flagReason: isDuplicate ? `Duplicate name in ${params.classCodeDoc.batchNumber}` : '',
    completedTasks: 0,
    totalTasks: 7,
    task1Strength: 0,
    task5Frames: 0,
    task6Clips: 0,
    taskCheckMap: emptyChecks,
    completedAllAt: null,
    activeSeconds: 0,
    tabSwitches: 0,
    largePastes: 0,
    resetVersion: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const enrollmentPath = `enrollments/${params.uid}`;
  try {
    if (isDuplicate) {
      // Quarantine duplicate account silently without touching original identity lock
      await setDoc(doc(db, 'enrollments', params.uid), baseEnrollment);
      return { status: 'duplicate_blocked', enrollment: baseEnrollment as unknown as EnrollmentDoc };
    }

    // Atomic batch: create enrollment + identity uniqueness lock together
    const batch = writeBatch(db);
    batch.set(doc(db, 'enrollments', params.uid), baseEnrollment);
    batch.set(doc(db, 'student_identities', identityKey), {
      uid: params.uid,
      batchNumber: params.classCodeDoc.batchNumber,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return { status: 'registered', enrollment: baseEnrollment as unknown as EnrollmentDoc };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, enrollmentPath);
  }
}

export async function applyNewClassCodeToExpiredStudent(
  uid: string,
  classCodeDoc: ClassCodeDoc
): Promise<void> {
  const path = `enrollments/${uid}`;
  try {
    await updateDoc(doc(db, 'enrollments', uid), {
      classCode: classCodeDoc.code,
      batchNumber: classCodeDoc.batchNumber,
      startsAt: classCodeDoc.startsAt,
      expiresAt: classCodeDoc.expiresAt,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchStudentProgress(uid: string): Promise<StudentProgressDoc | null> {
  const path = `student_progress/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'student_progress', uid));
    if (!snap.exists()) return null;
    return snap.data() as StudentProgressDoc;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function syncStudentProgressToCloud(params: {
  uid: string;
  session: StudioSessionPayload;
  enrollment: EnrollmentDoc;
  metrics: {
    activeSeconds: number;
    tabSwitches: number;
    largePastes: number;
  };
}): Promise<void> {
  const { uid, session, enrollment, metrics } = params;
  const resetVersion = enrollment.resetVersion || 0;
  const progressPayload = sanitizeProgressPayload(uid, session, resetVersion);

  const taskCheckMap = progressPayload.taskChecks;
  const completedTasks = Object.values(taskCheckMap).filter(Boolean).length;
  const task1Strength = computeTask1StrengthScore(progressPayload.task1);
  const task5Frames = [1, 2, 3, 4, 5].filter((n) => progressPayload.subChecks[`t5-frame-${n}`]).length;
  const task6Clips = [1, 2, 3, 4, 5].filter((n) => progressPayload.subChecks[`t6-clip-${n}`]).length;

  let completedAllAt: Timestamp | ReturnType<typeof serverTimestamp> | null = enrollment.completedAllAt || null;
  if (completedTasks >= 7 && !completedAllAt) {
    completedAllAt = serverTimestamp();
  } else if (completedTasks < 7) {
    completedAllAt = null;
  }

  const batch = writeBatch(db);
  batch.set(doc(db, 'student_progress', uid), progressPayload);
  batch.update(doc(db, 'enrollments', uid), {
    completedTasks,
    task1Strength,
    task5Frames,
    task6Clips,
    taskCheckMap,
    completedAllAt,
    activeSeconds: Math.max(enrollment.activeSeconds || 0, Math.floor(metrics.activeSeconds || 0)),
    tabSwitches: Math.max(enrollment.tabSwitches || 0, Math.floor(metrics.tabSwitches || 0)),
    largePastes: Math.max(enrollment.largePastes || 0, Math.floor(metrics.largePastes || 0)),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `student_progress/${uid}`);
  }
}

// --- INSTRUCTOR: CLASS CODES CRUD ---

export async function fetchAllClassCodes(): Promise<ClassCodeDoc[]> {
  const path = 'class_codes';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ClassCodeDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createClassCode(params: {
  batchNumber: string;
  startsAt: Date;
  durationMinutes: number;
  customCode?: string;
}): Promise<ClassCodeDoc> {
  const batchNumber = trimStr(params.batchNumber, 40) || 'Batch 1';
  const rawCode = params.customCode?.trim()
    ? params.customCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32)
    : generateClassCode(batchNumber);
  const code = rawCode.length >= 4 ? rawCode : generateClassCode(batchNumber);

  const startsAt = Timestamp.fromDate(params.startsAt);
  const expiresAt = Timestamp.fromDate(
    new Date(params.startsAt.getTime() + Math.max(5, params.durationMinutes) * 60_000)
  );

  const payload = {
    code,
    batchNumber,
    startsAt,
    expiresAt,
    revoked: false,
    archived: false,
    createdBy: INSTRUCTOR_EMAIL,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const path = `class_codes/${code}`;
  try {
    await setDoc(doc(db, 'class_codes', code), payload);
    return {
      ...payload,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateClassCodeSchedule(
  code: string,
  startsAt: Date,
  expiresAt: Date
): Promise<void> {
  const path = `class_codes/${code}`;
  try {
    await updateDoc(doc(db, 'class_codes', code), {
      startsAt: Timestamp.fromDate(startsAt),
      expiresAt: Timestamp.fromDate(expiresAt),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleClassCodeRevoked(code: string, revoked: boolean): Promise<void> {
  const path = `class_codes/${code}`;
  try {
    await updateDoc(doc(db, 'class_codes', code), {
      revoked,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleClassCodeArchived(code: string, archived: boolean): Promise<void> {
  const path = `class_codes/${code}`;
  try {
    await updateDoc(doc(db, 'class_codes', code), {
      archived,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function bulkExtendBatchTime(
  codeDoc: ClassCodeDoc,
  extraMinutes: number
): Promise<number> {
  const baseMs = Math.max(Date.now(), codeDoc.expiresAt.toMillis());
  const newExpires = Timestamp.fromDate(new Date(baseMs + extraMinutes * 60_000));
  const path = `class_codes/${codeDoc.code}`;

  try {
    const q = query(
      collection(db, 'enrollments'),
      where('batchNumber', '==', codeDoc.batchNumber)
    );
    const snap = await getDocs(q);
    const batch = writeBatch(db);
    batch.update(doc(db, 'class_codes', codeDoc.code), {
      expiresAt: newExpires,
      updatedAt: serverTimestamp(),
    });

    let updatedStudents = 0;
    snap.docs.forEach((d) => {
      const enr = d.data() as EnrollmentDoc;
      if (!enr.blocked) {
        const studentBaseMs = Math.max(Date.now(), enr.expiresAt.toMillis());
        const studentNewExp = Timestamp.fromDate(
          new Date(Math.max(newExpires.toMillis(), studentBaseMs + extraMinutes * 60_000))
        );
        batch.update(d.ref, {
          expiresAt: studentNewExp,
          updatedAt: serverTimestamp(),
        });
        updatedStudents++;
      }
    });

    await batch.commit();
    return updatedStudents;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteClassCode(
  codeDoc: ClassCodeDoc,
  alsoDeleteBatchStudents: boolean
): Promise<number> {
  const path = `class_codes/${codeDoc.code}`;
  try {
    let deletedStudents = 0;
    if (alsoDeleteBatchStudents) {
      const q = query(
        collection(db, 'enrollments'),
        where('batchNumber', '==', codeDoc.batchNumber)
      );
      const snap = await getDocs(q);
      for (const d of snap.docs) {
        const enr = d.data() as EnrollmentDoc;
        await deleteStudentCompletely(enr);
        deletedStudents++;
      }
    }
    await deleteDoc(doc(db, 'class_codes', codeDoc.code));
    return deletedStudents;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- INSTRUCTOR: REGISTERED STUDENTS CRUD ---

export async function fetchAllEnrollments(): Promise<EnrollmentDoc[]> {
  const path = 'enrollments';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as EnrollmentDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function instructorEditStudentIdentity(
  enr: EnrollmentDoc,
  updates: {
    firstName: string;
    middleName: string;
    noMiddleName: boolean;
    lastName: string;
    batchNumber: string;
  }
): Promise<void> {
  const firstName = trimStr(updates.firstName, 80);
  const middleName = updates.noMiddleName ? '' : trimStr(updates.middleName, 80);
  const lastName = trimStr(updates.lastName, 80);
  const batchNumber = trimStr(updates.batchNumber, 40);
  const fullName = buildFullName(firstName, middleName, updates.noMiddleName, lastName);
  const newIdentityKey = buildIdentityKey(batchNumber, firstName, middleName, lastName);

  const path = `enrollments/${enr.uid}`;
  try {
    const batch = writeBatch(db);
    if (enr.identityKey && enr.identityKey !== newIdentityKey) {
      // Remove old identity lock only if it belonged to this uid
      const oldSnap = await getDoc(doc(db, 'student_identities', enr.identityKey));
      if (oldSnap.exists() && (oldSnap.data() as { uid?: string }).uid === enr.uid) {
        batch.delete(doc(db, 'student_identities', enr.identityKey));
      }
      batch.set(doc(db, 'student_identities', newIdentityKey), {
        uid: enr.uid,
        batchNumber,
        createdAt: serverTimestamp(),
      });
    }

    batch.update(doc(db, 'enrollments', enr.uid), {
      firstName,
      middleName,
      noMiddleName: updates.noMiddleName,
      lastName,
      fullName,
      batchNumber,
      identityKey: newIdentityKey,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function instructorUpdateStudentExpiry(uid: string, expiresAt: Date): Promise<void> {
  const path = `enrollments/${uid}`;
  try {
    await updateDoc(doc(db, 'enrollments', uid), {
      expiresAt: Timestamp.fromDate(expiresAt),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function instructorSetStudentFlags(
  uid: string,
  flags: Partial<Pick<EnrollmentDoc, 'blocked' | 'revoked' | 'flagged' | 'flagReason'>>
): Promise<void> {
  const path = `enrollments/${uid}`;
  try {
    await updateDoc(doc(db, 'enrollments', uid), {
      ...flags,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function instructorResetStudentProgress(enr: EnrollmentDoc): Promise<void> {
  const nextResetVersion = (enr.resetVersion || 0) + 1;
  const path = `enrollments/${enr.uid}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'enrollments', enr.uid), {
      completedTasks: 0,
      task1Strength: 0,
      task5Frames: 0,
      task6Clips: 0,
      taskCheckMap: sanitizeTaskChecks(undefined),
      completedAllAt: null,
      resetVersion: nextResetVersion,
      updatedAt: serverTimestamp(),
    });
    batch.delete(doc(db, 'student_progress', enr.uid));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteStudentCompletely(enr: EnrollmentDoc): Promise<void> {
  const path = `enrollments/${enr.uid}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'enrollments', enr.uid));
    batch.delete(doc(db, 'student_progress', enr.uid));
    if (enr.identityKey) {
      const idSnap = await getDoc(doc(db, 'student_identities', enr.identityKey));
      if (idSnap.exists() && (idSnap.data() as { uid?: string }).uid === enr.uid) {
        batch.delete(doc(db, 'student_identities', enr.identityKey));
      }
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- INSTRUCTOR: LIVE BROADCAST ---

export async function fetchActiveAnnouncement(): Promise<ClassAnnouncementDoc | null> {
  const path = 'class_announcements/active';
  try {
    const snap = await getDoc(doc(db, 'class_announcements', 'active'));
    if (!snap.exists()) return null;
    return snap.data() as ClassAnnouncementDoc;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function publishLiveBroadcast(message: string, targetBatch: string): Promise<void> {
  const path = 'class_announcements/active';
  try {
    await setDoc(doc(db, 'class_announcements', 'active'), {
      message: trimStr(message, 300),
      targetBatch: trimStr(targetBatch, 40) || 'ALL',
      active: true,
      updatedBy: INSTRUCTOR_EMAIL,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function clearLiveBroadcast(): Promise<void> {
  const path = 'class_announcements/active';
  try {
    await setDoc(doc(db, 'class_announcements', 'active'), {
      message: '',
      targetBatch: 'ALL',
      active: false,
      updatedBy: INSTRUCTOR_EMAIL,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// --- SANITIZED BATCH CSV GRADEBOOK EXPORT ---

export function exportBatchCsvGradebook(
  enrollments: EnrollmentDoc[],
  selectedBatch: string
): void {
  const headers = [
    'Full Name',
    'Email',
    'Batch #',
    'Status',
    'Class Code',
    'Tasks Completed',
    'Completion %',
    'Task 1',
    'Task 2',
    'Task 3',
    'Task 4',
    'Task 5',
    'Task 6',
    'Task 7',
    'Task 1 Strength (/5)',
    'Task 5 Frames (/5)',
    'Task 6 Clips (/5)',
    'Completed All At',
    'Flagged',
    'Flag Reason',
    'Active Time',
    'Tab Switches',
    'Large Pastes',
  ];

  const nowMs = Date.now();
  const rows = enrollments.map((enr) => {
    const status = computeEnrollmentStatus(enr, nowMs);
    const pct = Math.round(((enr.completedTasks || 0) / (enr.totalTasks || 7)) * 100);
    const checks = enr.taskCheckMap || {};
    const completedAt = enr.completedAllAt?.toDate?.()?.toISOString?.() || '';
    return [
      enr.fullName,
      enr.email,
      enr.batchNumber,
      status.toUpperCase(),
      enr.classCode,
      `${enr.completedTasks || 0}/${enr.totalTasks || 7}`,
      `${pct}%`,
      checks.task1 ? 'Done' : '',
      checks.task2 ? 'Done' : '',
      checks.task3 ? 'Done' : '',
      checks.task4 ? 'Done' : '',
      checks.task5 ? 'Done' : '',
      checks.task6 ? 'Done' : '',
      checks.task7 ? 'Done' : '',
      enr.task1Strength ?? 0,
      enr.task5Frames ?? 0,
      enr.task6Clips ?? 0,
      completedAt,
      enr.flagged ? 'YES' : 'NO',
      enr.flagReason || '',
      formatDurationShort(enr.activeSeconds || 0),
      enr.tabSwitches || 0,
      enr.largePastes || 0,
    ]
      .map(sanitizeCsvCell)
      .join(',');
  });

  const csvContent = [headers.map(sanitizeCsvCell).join(','), ...rows].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const batchSlug = selectedBatch === 'ALL' ? 'all-batches' : selectedBatch.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  a.href = url;
  a.download = `prompt-engineering-gradebook-${batchSlug}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
