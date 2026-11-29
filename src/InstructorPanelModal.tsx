import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import {
  AlertTriangle,
  Archive,
  Ban,
  Check,
  Clock,
  Copy,
  Download,
  Edit3,
  KeyRound,
  Megaphone,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  bulkExtendBatchTime,
  clearLiveBroadcast,
  createClassCode,
  deleteClassCode,
  deleteStudentCompletely,
  exportBatchCsvGradebook,
  fetchActiveAnnouncement,
  fetchAllClassCodes,
  fetchAllEnrollments,
  instructorEditStudentIdentity,
  instructorResetStudentProgress,
  instructorSetStudentFlags,
  instructorUpdateStudentExpiry,
  publishLiveBroadcast,
  toggleClassCodeArchived,
  toggleClassCodeRevoked,
  updateClassCodeSchedule,
} from './classroomService';
import {
  type ClassAnnouncementDoc,
  type ClassCodeDoc,
  computeEnrollmentStatus,
  type EnrollmentDoc,
  formatDurationShort,
  formatRemainingTime,
  toDatetimeLocalValue,
} from './classroomTypes';

interface InstructorPanelModalProps {
  open: boolean;
  onClose: () => void;
}

type PanelTab = 'codes' | 'students';
type StatusFilter = 'all' | 'completed' | 'in_progress' | 'active' | 'expired_locked' | 'flagged';

const MODAL_SPRING = { type: 'spring' as const, stiffness: 360, damping: 28, mass: 0.85 };
const DURATION_PRESETS = [
  { label: '30m', mins: 30 },
  { label: '60m', mins: 60 },
  { label: '90m', mins: 90 },
  { label: '2h', mins: 120 },
  { label: '3h', mins: 180 },
  { label: '24h', mins: 1440 },
];

function toast(message: string) {
  window.dispatchEvent(new CustomEvent('studio:toast', { detail: { message } }));
}

export const InstructorPanelModal: React.FC<InstructorPanelModalProps> = ({ open, onClose }) => {
  const [activeTab, setActiveTab] = useState<PanelTab>('codes');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [codes, setCodes] = useState<ClassCodeDoc[]>([]);
  const [enrollments, setEnrollments] = useState<EnrollmentDoc[]>([]);
  const [announcement, setAnnouncement] = useState<ClassAnnouncementDoc | null>(null);

  // Live broadcast bar
  const [broadcastOpen, setBroadcastOpen] = useState(false);
  const [broadcastMsg, setBroadcastMsg] = useState('');
  const [broadcastTarget, setBroadcastTarget] = useState('ALL');
  const [broadcastBusy, setBroadcastBusy] = useState(false);

  // Class code generator form
  const [newBatch, setNewBatch] = useState('Batch 1');
  const [newStartLocal, setNewStartLocal] = useState(() => toDatetimeLocalValue(new Date()));
  const [newDurationMins, setNewDurationMins] = useState(120);
  const [customCode, setCustomCode] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Inline editors for class codes
  const [editingScheduleCode, setEditingScheduleCode] = useState<string | null>(null);
  const [editStartLocal, setEditStartLocal] = useState('');
  const [editExpireLocal, setEditExpireLocal] = useState('');
  const [deletingCode, setDeletingCode] = useState<string | null>(null);
  const [deleteWithStudents, setDeleteWithStudents] = useState(false);

  // Student filters
  const [searchQuery, setSearchQuery] = useState('');
  const [batchFilter, setBatchFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  // Inline editors for students
  const [editingStudentUid, setEditingStudentUid] = useState<string | null>(null);
  const [editFirst, setEditFirst] = useState('');
  const [editMiddle, setEditMiddle] = useState('');
  const [editNoMiddle, setEditNoMiddle] = useState(false);
  const [editLast, setEditLast] = useState('');
  const [editBatch, setEditBatch] = useState('');

  const [editingExpiryUid, setEditingExpiryUid] = useState<string | null>(null);
  const [editStudentExpiryLocal, setEditStudentExpiryLocal] = useState('');

  const [confirmingAction, setConfirmingAction] = useState<{
    type: 'reset' | 'delete';
    uid: string;
  } | null>(null);

  const [nowMs, setNowMs] = useState(() => Date.now());

  const refreshAll = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [cList, eList, ann] = await Promise.all([
        fetchAllClassCodes(),
        fetchAllEnrollments(),
        fetchActiveAnnouncement(),
      ]);
      setCodes(cList);
      setEnrollments(eList);
      setAnnouncement(ann);
      if (ann?.active) {
        setBroadcastMsg(ann.message || '');
        setBroadcastTarget(ann.targetBatch || 'ALL');
      }
      setNowMs(Date.now());
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load instructor data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      setNewStartLocal(toDatetimeLocalValue(new Date()));
      void refreshAll();
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const t = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(t);
  }, [open]);

  const allBatches = useMemo(() => {
    const set = new Set<string>();
    codes.forEach((c) => set.add(c.batchNumber));
    enrollments.forEach((e) => set.add(e.batchNumber));
    return Array.from(set).sort();
  }, [codes, enrollments]);

  const visibleCodes = useMemo(
    () => codes.filter((c) => (showArchived ? true : !c.archived)),
    [codes, showArchived]
  );

  // Batch-filtered students (before status filter, for summary & filter counts)
  const batchAndSearchStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrollments.filter((enr) => {
      if (batchFilter !== 'ALL' && enr.batchNumber !== batchFilter) return false;
      if (!q) return true;
      return (
        enr.fullName.toLowerCase().includes(q) ||
        enr.email.toLowerCase().includes(q) ||
        enr.classCode.toLowerCase().includes(q)
      );
    });
  }, [enrollments, batchFilter, searchQuery]);

  const statusCounts = useMemo(() => {
    const counts: Record<StatusFilter, number> = {
      all: batchAndSearchStudents.length,
      completed: 0,
      in_progress: 0,
      active: 0,
      expired_locked: 0,
      flagged: 0,
    };
    batchAndSearchStudents.forEach((enr) => {
      const st = computeEnrollmentStatus(enr, nowMs);
      if (enr.completedTasks >= enr.totalTasks) counts.completed++;
      if (enr.completedTasks > 0 && enr.completedTasks < enr.totalTasks) counts.in_progress++;
      if (st === 'active' || st === 'completed') counts.active++;
      if (st === 'expired' || st === 'blocked' || st === 'revoked') counts.expired_locked++;
      if (enr.flagged) counts.flagged++;
    });
    return counts;
  }, [batchAndSearchStudents, nowMs]);

  const filteredStudents = useMemo(() => {
    return batchAndSearchStudents.filter((enr) => {
      const st = computeEnrollmentStatus(enr, nowMs);
      switch (statusFilter) {
        case 'completed':
          return enr.completedTasks >= enr.totalTasks;
        case 'in_progress':
          return enr.completedTasks > 0 && enr.completedTasks < enr.totalTasks;
        case 'active':
          return st === 'active' || st === 'completed';
        case 'expired_locked':
          return st === 'expired' || st === 'blocked' || st === 'revoked';
        case 'flagged':
          return enr.flagged;
        default:
          return true;
      }
    });
  }, [batchAndSearchStudents, statusFilter, nowMs]);

  const batchSummary = useMemo(() => {
    const total = batchAndSearchStudents.length;
    const completedAll = batchAndSearchStudents.filter((e) => e.completedTasks >= e.totalTasks).length;
    const avgPct =
      total > 0
        ? Math.round(
            batchAndSearchStudents.reduce((acc, e) => acc + (e.completedTasks / (e.totalTasks || 7)) * 100, 0) /
              total
          )
        : 0;
    const flagged = batchAndSearchStudents.filter((e) => e.flagged).length;
    return { total, completedAll, avgPct, flagged };
  }, [batchAndSearchStudents]);

  const mostIncompleteTasks = useMemo(() => {
    if (batchAndSearchStudents.length === 0) return [];
    const taskLabels = [
      { key: 'task1', label: 'Task 1 · Positive Prompt' },
      { key: 'task2', label: 'Task 2 · Negative Prompt' },
      { key: 'task3', label: 'Task 3 · 50s Video Script' },
      { key: 'task4', label: 'Task 4 · Motion JSON' },
      { key: 'task5', label: 'Task 5 · 5 Image Frames' },
      { key: 'task6', label: 'Task 6 · 5 Video Clips' },
      { key: 'task7', label: 'Task 7 · Voiceover & Cut' },
    ];
    return taskLabels
      .map((t) => {
        const missing = batchAndSearchStudents.filter((e) => !e.taskCheckMap?.[t.key]).length;
        return { ...t, missing, pctMissing: Math.round((missing / batchAndSearchStudents.length) * 100) };
      })
      .filter((t) => t.missing > 0)
      .sort((a, b) => b.missing - a.missing)
      .slice(0, 3);
  }, [batchAndSearchStudents]);

  // Handlers
  const handleCreateCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const startDate = new Date(newStartLocal);
    if (Number.isNaN(startDate.getTime())) {
      toast('Please choose a valid start date/time.');
      return;
    }
    setLoading(true);
    try {
      const created = await createClassCode({
        batchNumber: newBatch,
        startsAt: startDate,
        durationMinutes: newDurationMins,
        customCode: customCode || undefined,
      });
      setCustomCode('');
      toast(`Created class code ${created.code} (${created.batchNumber})`);
      await refreshAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to create class code.');
      setLoading(false);
    }
  };

  const handleCopyRawCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      toast(`Copied code: ${code}`);
      window.setTimeout(() => setCopiedCode((prev) => (prev === code ? null : prev)), 1500);
    } catch {
      toast(`Code: ${code}`);
    }
  };

  const handleSaveSchedule = async (code: string) => {
    const s = new Date(editStartLocal);
    const ex = new Date(editExpireLocal);
    if (Number.isNaN(s.getTime()) || Number.isNaN(ex.getTime()) || ex <= s) {
      toast('Expiration must be after Start time.');
      return;
    }
    setLoading(true);
    try {
      await updateClassCodeSchedule(code, s, ex);
      setEditingScheduleCode(null);
      toast(`Updated schedule for ${code}`);
      await refreshAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update schedule.');
      setLoading(false);
    }
  };

  const handleBulkExtend = async (codeDoc: ClassCodeDoc, mins: number) => {
    setLoading(true);
    try {
      const count = await bulkExtendBatchTime(codeDoc, mins);
      toast(`Extended ${codeDoc.batchNumber} by +${mins}m (${count} student${count === 1 ? '' : 's'} updated)`);
      await refreshAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Bulk extend failed.');
      setLoading(false);
    }
  };

  const handleDeleteCode = async (codeDoc: ClassCodeDoc) => {
    setLoading(true);
    try {
      const deletedCount = await deleteClassCode(codeDoc, deleteWithStudents);
      setDeletingCode(null);
      setDeleteWithStudents(false);
      toast(
        deleteWithStudents
          ? `Deleted ${codeDoc.code} and ${deletedCount} student record${deletedCount === 1 ? '' : 's'}.`
          : `Deleted class code ${codeDoc.code}.`
      );
      await refreshAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Delete failed.');
      setLoading(false);
    }
  };

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!broadcastMsg.trim()) return;
    setBroadcastBusy(true);
    try {
      await publishLiveBroadcast(broadcastMsg.trim(), broadcastTarget);
      toast(`Live broadcast sent to ${broadcastTarget === 'ALL' ? 'All Batches' : broadcastTarget}!`);
      await refreshAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Broadcast failed.');
    } finally {
      setBroadcastBusy(false);
    }
  };

  const handleClearBroadcast = async () => {
    setBroadcastBusy(true);
    try {
      await clearLiveBroadcast();
      setBroadcastMsg('');
      toast('Live broadcast cleared.');
      await refreshAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to clear broadcast.');
    } finally {
      setBroadcastBusy(false);
    }
  };

  const handleSaveStudentEdit = async (enr: EnrollmentDoc) => {
    if (!editFirst.trim() || !editLast.trim() || !editBatch.trim()) {
      toast('First name, last name, and batch are required.');
      return;
    }
    setLoading(true);
    try {
      await instructorEditStudentIdentity(enr, {
        firstName: editFirst,
        middleName: editNoMiddle ? '' : editMiddle,
        noMiddleName: editNoMiddle,
        lastName: editLast,
        batchNumber: editBatch,
      });
      setEditingStudentUid(null);
      toast('Updated student profile & identity lock.');
      await refreshAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update student.');
      setLoading(false);
    }
  };

  const handleSaveStudentExpiry = async (uid: string) => {
    const dt = new Date(editStudentExpiryLocal);
    if (Number.isNaN(dt.getTime())) {
      toast('Select a valid expiration date/time.');
      return;
    }
    setLoading(true);
    try {
      await instructorUpdateStudentExpiry(uid, dt);
      setEditingExpiryUid(null);
      toast('Updated student expiration time.');
      await refreshAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update expiry.');
      setLoading(false);
    }
  };

  const handleConfirmStudentAction = async (enr: EnrollmentDoc) => {
    if (!confirmingAction) return;
    setLoading(true);
    try {
      if (confirmingAction.type === 'reset') {
        await instructorResetStudentProgress(enr);
        toast(`Reset progress for ${enr.fullName}.`);
      } else {
        await deleteStudentCompletely(enr);
        toast(`Deleted ${enr.fullName} (enrollment, progress & identity lock cleared).`);
      }
      setConfirmingAction(null);
      await refreshAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Action failed.');
      setLoading(false);
    }
  };

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[75] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
            onClick={onClose}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 14 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              transition={MODAL_SPRING}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100"
            >
              {/* Top Modal Header */}
              <div className="px-5 py-4 border-b border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50/80 dark:bg-slate-900/95">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-sm">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white leading-tight">
                      Instructor Control Panel
                    </h2>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                      Manage class codes, student enrollments, and live broadcasts
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setBroadcastOpen((v) => !v)}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold border flex items-center gap-1.5 ${
                      announcement?.active
                        ? 'bg-indigo-600 text-white border-indigo-500'
                        : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:bg-indigo-500/10'
                    }`}
                  >
                    <Megaphone className="w-3.5 h-3.5" />
                    <span>Broadcast</span>
                    {announcement?.active && <span className="w-1.5 h-1.5 rounded-full bg-amber-300" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => void refreshAll()}
                    disabled={loading}
                    className="px-3 py-1.5 rounded-full text-xs font-bold bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center gap-1.5 disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>

                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close instructor panel"
                    className="p-2 rounded-full hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-500"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Collapsible Live Broadcast Bar */}
              <AnimatePresence initial={false}>
                {broadcastOpen && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    className="overflow-hidden border-b border-indigo-500/25 bg-indigo-500/10 dark:bg-indigo-950/40"
                  >
                    <form
                      onSubmit={handleSendBroadcast}
                      className="px-5 py-3 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
                    >
                      <select
                        value={broadcastTarget}
                        onChange={(e) => setBroadcastTarget(e.target.value)}
                        aria-label="Broadcast target batch"
                        className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200"
                      >
                        <option value="ALL">All Batches</option>
                        {allBatches.map((b) => (
                          <option key={b} value={b}>
                            {b}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={broadcastMsg}
                        onChange={(e) => setBroadcastMsg(e.target.value)}
                        maxLength={300}
                        placeholder="Send a live one-line announcement to connected students..."
                        className="flex-1 px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-white"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="submit"
                          disabled={broadcastBusy || !broadcastMsg.trim()}
                          className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold disabled:opacity-60"
                        >
                          Send Live
                        </button>
                        {announcement?.active && (
                          <button
                            type="button"
                            onClick={() => void handleClearBroadcast()}
                            disabled={broadcastBusy}
                            className="px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 text-xs font-bold"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    </form>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Tab Switcher */}
              <div className="px-5 pt-3 pb-2 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3">
                <div className="inline-flex items-center p-1 rounded-full bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700">
                  {[
                    { id: 'codes' as const, label: 'Class Codes', count: codes.length, Icon: KeyRound },
                    { id: 'students' as const, label: 'Registered Students', count: enrollments.length, Icon: Users },
                  ].map(({ id, label, count, Icon }) => {
                    const active = activeTab === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setActiveTab(id)}
                        className={`relative px-4 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 ${
                          active ? 'text-white' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="instructor-active-tab"
                            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                            className="absolute inset-0 rounded-full bg-indigo-600 shadow-sm"
                          />
                        )}
                        <Icon className="w-3.5 h-3.5 relative z-10" />
                        <span className="relative z-10">{label}</span>
                        <span
                          className={`relative z-10 px-1.5 py-0.5 rounded-full text-[10px] ${
                            active ? 'bg-white/20 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {errorMsg && (
                <div className="mx-5 mt-3 p-3 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 flex items-start justify-between gap-2">
                  <span className="break-all">{errorMsg}</span>
                  <button type="button" onClick={() => setErrorMsg(null)} className="shrink-0">
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Scrollable Tab Body */}
              <div className="flex-1 overflow-y-auto p-5 space-y-5">
                {activeTab === 'codes' && (
                  <>
                    {/* Generate Class Code Form */}
                    <form
                      onSubmit={handleCreateCode}
                      className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/70 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-xs font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                          Generate New Class Access Code
                        </h3>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          Unlocks full Prompt Engineering Studio for the batch window
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                            Batch Number / Label
                          </label>
                          <input
                            type="text"
                            value={newBatch}
                            onChange={(e) => setNewBatch(e.target.value)}
                            maxLength={40}
                            required
                            placeholder="Batch 1"
                            className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                            Start Date &amp; Time
                          </label>
                          <input
                            type="datetime-local"
                            value={newStartLocal}
                            onChange={(e) => setNewStartLocal(e.target.value)}
                            required
                            className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                            Custom Code (Optional)
                          </label>
                          <input
                            type="text"
                            value={customCode}
                            onChange={(e) => setCustomCode(e.target.value.toUpperCase())}
                            maxLength={32}
                            placeholder="Auto-generated if blank"
                            className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-mono text-xs uppercase"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-bold uppercase text-slate-500 mr-1">Duration:</span>
                          {DURATION_PRESETS.map((p) => (
                            <button
                              key={p.mins}
                              type="button"
                              onClick={() => setNewDurationMins(p.mins)}
                              className={`px-2.5 py-1 rounded-full text-xs font-bold border ${
                                newDurationMins === p.mins
                                  ? 'bg-indigo-600 text-white border-indigo-600'
                                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                              }`}
                            >
                              {p.label}
                            </button>
                          ))}
                          <input
                            type="number"
                            min={5}
                            max={10080}
                            value={newDurationMins}
                            onChange={(e) => setNewDurationMins(Math.max(5, Number(e.target.value) || 60))}
                            aria-label="Duration in minutes"
                            className="w-20 px-2.5 py-1 rounded-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-bold text-center"
                          />
                          <span className="text-[11px] text-slate-500">mins</span>
                        </div>

                        <button
                          type="submit"
                          disabled={loading}
                          className="px-4 py-2 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm disabled:opacity-60"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Generate Class Code</span>
                        </button>
                      </div>
                    </form>

                    {/* Class Codes Header + Show Archived Toggle */}
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                        Active &amp; Scheduled Codes ({visibleCodes.length})
                      </h3>
                      <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={showArchived}
                          onChange={(e) => setShowArchived(e.target.checked)}
                          className="rounded text-indigo-600 focus:ring-indigo-500"
                        />
                        <span>Show Archived</span>
                      </label>
                    </div>

                    {visibleCodes.length === 0 ? (
                      <div className="p-8 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-sm text-slate-500">
                        No class codes yet. Generate one above to open a batch session.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {visibleCodes.map((c) => {
                          const startDate = c.startsAt.toDate();
                          const expDate = c.expiresAt.toDate();
                          const isExpired = nowMs > expDate.getTime();
                          const isUpcoming = nowMs < startDate.getTime();
                          const badge = c.revoked
                            ? { text: 'Revoked', cls: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30' }
                            : c.archived
                              ? { text: 'Archived', cls: 'bg-slate-500/15 text-slate-600 dark:text-slate-400 border-slate-500/30' }
                              : isExpired
                                ? { text: 'Expired', cls: 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30' }
                                : isUpcoming
                                  ? { text: 'Scheduled', cls: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30' }
                                  : { text: 'Active', cls: 'bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/30' };

                          return (
                            <div
                              key={c.code}
                              className="p-4 rounded-2xl bg-white dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/70 space-y-3"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="px-3 py-1 rounded-xl bg-slate-900 dark:bg-slate-950 text-indigo-300 font-mono text-sm font-extrabold tracking-wider">
                                    {c.code}
                                  </span>
                                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-indigo-500/15 text-indigo-700 dark:text-indigo-300">
                                    {c.batchNumber}
                                  </span>
                                  <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${badge.cls}`}>
                                    {badge.text}
                                  </span>
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => void handleCopyRawCode(c.code)}
                                    className="px-2.5 py-1 rounded-full text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white flex items-center gap-1"
                                  >
                                    {copiedCode === c.code ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                                    <span>{copiedCode === c.code ? 'Copied' : 'Copy Code'}</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingScheduleCode(editingScheduleCode === c.code ? null : c.code);
                                      setEditStartLocal(toDatetimeLocalValue(startDate));
                                      setEditExpireLocal(toDatetimeLocalValue(expDate));
                                    }}
                                    className="px-2.5 py-1 rounded-full text-xs font-bold bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-600 flex items-center gap-1"
                                  >
                                    <Clock className="w-3.5 h-3.5" />
                                    <span>Edit Time</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => void toggleClassCodeRevoked(c.code, !c.revoked).then(refreshAll)}
                                    className="px-2.5 py-1 rounded-full text-xs font-bold bg-amber-500/15 hover:bg-amber-500/25 text-amber-800 dark:text-amber-300"
                                  >
                                    {c.revoked ? 'Reactivate' : 'Revoke'}
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => void toggleClassCodeArchived(c.code, !c.archived).then(refreshAll)}
                                    className="px-2.5 py-1 rounded-full text-xs font-bold bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center gap-1"
                                  >
                                    <Archive className="w-3 h-3" />
                                    <span>{c.archived ? 'Unarchive' : 'Archive'}</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => {
                                      setDeletingCode(deletingCode === c.code ? null : c.code);
                                      setDeleteWithStudents(false);
                                    }}
                                    className="px-2.5 py-1 rounded-full text-xs font-bold bg-rose-500/15 hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 flex items-center gap-1"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                    <span>Delete</span>
                                  </button>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                                <span>
                                  Window: <strong className="text-slate-700 dark:text-slate-200">{startDate.toLocaleString()}</strong> →{' '}
                                  <strong className="text-slate-700 dark:text-slate-200">{expDate.toLocaleString()}</strong>
                                </span>

                                <div className="flex items-center gap-1.5">
                                  <span className="text-[11px] font-bold">Bulk Extend Batch:</span>
                                  {[15, 30, 60].map((m) => (
                                    <button
                                      key={m}
                                      type="button"
                                      onClick={() => void handleBulkExtend(c, m)}
                                      className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-teal-500/15 hover:bg-teal-500/25 text-teal-700 dark:text-teal-300 border border-teal-500/25"
                                    >
                                      +{m}m
                                    </button>
                                  ))}
                                </div>
                              </div>

                              {/* Inline Schedule Editor */}
                              {editingScheduleCode === c.code && (
                                <div className="pt-2 border-t border-slate-200 dark:border-slate-700 flex flex-wrap items-end gap-2">
                                  <div>
                                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Start</label>
                                    <input
                                      type="datetime-local"
                                      value={editStartLocal}
                                      onChange={(e) => setEditStartLocal(e.target.value)}
                                      className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Expiration</label>
                                    <input
                                      type="datetime-local"
                                      value={editExpireLocal}
                                      onChange={(e) => setEditExpireLocal(e.target.value)}
                                      className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs"
                                    />
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => void handleSaveSchedule(c.code)}
                                    className="px-3.5 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-bold"
                                  >
                                    Save Window
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingScheduleCode(null)}
                                    className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-700 text-xs font-bold"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              )}

                              {/* Inline Delete Confirmation */}
                              {deletingCode === c.code && (
                                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 flex flex-wrap items-center justify-between gap-3">
                                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-rose-800 dark:text-rose-200 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={deleteWithStudents}
                                      onChange={(e) => setDeleteWithStudents(e.target.checked)}
                                      className="rounded text-rose-600"
                                    />
                                    <span>Also delete all students &amp; identity locks in {c.batchNumber} (clean re-test)</span>
                                  </label>
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => void handleDeleteCode(c)}
                                      className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold"
                                    >
                                      Confirm Delete
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setDeletingCode(null)}
                                      className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 text-xs font-bold"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}

                {activeTab === 'students' && (
                  <>
                    {/* Batch Summary Bar */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/70">
                        <div className="text-[11px] font-bold uppercase text-slate-500">Registered</div>
                        <div className="text-2xl font-extrabold text-slate-900 dark:text-white mt-0.5">{batchSummary.total}</div>
                      </div>
                      <div className="p-3.5 rounded-2xl bg-teal-500/10 border border-teal-500/25">
                        <div className="text-[11px] font-bold uppercase text-teal-700 dark:text-teal-300">Completed All (7/7)</div>
                        <div className="text-2xl font-extrabold text-teal-700 dark:text-teal-300 mt-0.5">{batchSummary.completedAll}</div>
                      </div>
                      <div className="p-3.5 rounded-2xl bg-indigo-500/10 border border-indigo-500/25">
                        <div className="text-[11px] font-bold uppercase text-indigo-700 dark:text-indigo-300">Avg Completion</div>
                        <div className="text-2xl font-extrabold text-indigo-700 dark:text-indigo-300 mt-0.5">{batchSummary.avgPct}%</div>
                      </div>
                      <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/25">
                        <div className="text-[11px] font-bold uppercase text-rose-700 dark:text-rose-300">Flagged</div>
                        <div className="text-2xl font-extrabold text-rose-700 dark:text-rose-300 mt-0.5">{batchSummary.flagged}</div>
                      </div>
                    </div>

                    {/* Most-Incomplete Tasks Insight Strip */}
                    {mostIncompleteTasks.length > 0 && (
                      <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-extrabold uppercase tracking-wider text-amber-800 dark:text-amber-300 flex items-center gap-1.5 mr-1">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>Most-Incomplete Tasks:</span>
                        </span>
                        {mostIncompleteTasks.map((item) => (
                          <span
                            key={item.key}
                            className="px-2.5 py-1 rounded-full bg-white/80 dark:bg-slate-900/70 border border-amber-500/30 font-bold text-slate-800 dark:text-slate-200"
                          >
                            {item.label} ({item.missing} pending · {item.pctMissing}%)
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Search, Batch Filter, CSV Export */}
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <div className="relative flex-1">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search by student name, email, or class code..."
                          className="w-full pl-10 pr-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm"
                        />
                      </div>

                      <select
                        value={batchFilter}
                        onChange={(e) => setBatchFilter(e.target.value)}
                        aria-label="Filter by batch"
                        className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold"
                      >
                        <option value="ALL">All Batches</option>
                        {allBatches.map((b) => (
                          <option key={b} value={b}>
                            {b}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        onClick={() => {
                          exportBatchCsvGradebook(filteredStudents, batchFilter);
                          toast('Batch CSV gradebook exported!');
                        }}
                        disabled={filteredStudents.length === 0}
                        className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Export Batch CSV</span>
                      </button>
                    </div>

                    {/* Status Filter Chips */}
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          { id: 'all', label: 'All' },
                          { id: 'completed', label: 'Completed' },
                          { id: 'in_progress', label: 'In Progress' },
                          { id: 'active', label: 'Active' },
                          { id: 'expired_locked', label: 'Expired / Locked' },
                          { id: 'flagged', label: 'Flagged' },
                        ] as const
                      ).map((chip) => {
                        const active = statusFilter === chip.id;
                        return (
                          <button
                            key={chip.id}
                            type="button"
                            onClick={() => setStatusFilter(chip.id)}
                            className={`px-3 py-1 rounded-full text-xs font-bold border ${
                              active
                                ? 'bg-indigo-600 text-white border-indigo-600'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            {chip.label} ({statusCounts[chip.id]})
                          </button>
                        );
                      })}
                    </div>

                    {/* Student Rows */}
                    {filteredStudents.length === 0 ? (
                      <div className="p-8 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-sm text-slate-500">
                        No students match the current filter.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {filteredStudents.map((enr) => {
                          const st = computeEnrollmentStatus(enr, nowMs);
                          const remainingMs = Math.max(0, enr.expiresAt.toMillis() - nowMs);
                          const statusChip =
                            st === 'completed'
                              ? 'bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/30'
                              : st === 'active'
                                ? 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30'
                                : st === 'blocked' || st === 'revoked'
                                  ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30'
                                  : 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30';

                          return (
                            <div
                              key={enr.uid}
                              className="p-4 rounded-2xl bg-white dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/70 space-y-3"
                            >
                              <div className="flex flex-wrap items-start justify-between gap-3">
                                <div className="space-y-1 min-w-0">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-extrabold text-sm text-slate-900 dark:text-white">
                                      {enr.fullName}
                                    </span>
                                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
                                      {enr.batchNumber}
                                    </span>
                                    <span className="font-mono text-[11px] text-slate-500">{enr.classCode}</span>
                                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase border ${statusChip}`}>
                                      {st}
                                    </span>
                                    {enr.flagged && (
                                      <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-600 text-white flex items-center gap-1">
                                        <ShieldAlert className="w-3 h-3" />
                                        <span>{enr.flagReason || 'Flagged'}</span>
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-3">
                                    <span>{enr.email}</span>
                                    <span>
                                      Remaining: <strong>{st === 'expired' ? 'Expired' : formatRemainingTime(remainingMs)}</strong>
                                    </span>
                                    {enr.completedAllAt && (
                                      <span>
                                        Finished: <strong>{enr.completedAllAt.toDate().toLocaleString()}</strong>
                                      </span>
                                    )}
                                  </div>
                                </div>

                                {/* Progress Badges */}
                                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                                  <span className="px-2.5 py-1 rounded-full bg-indigo-500/15 text-indigo-700 dark:text-indigo-300">
                                    {enr.completedTasks}/{enr.totalTasks} Tasks
                                  </span>
                                  <span className="px-2.5 py-1 rounded-full bg-teal-500/15 text-teal-700 dark:text-teal-300">
                                    T1 Strength {enr.task1Strength}/5
                                  </span>
                                  <span className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
                                    Frames {enr.task5Frames}/5 · Clips {enr.task6Clips}/5
                                  </span>
                                </div>
                              </div>

                              {/* Per-Task Chips + Subtle Passive Activity Metrics */}
                              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                <div className="flex flex-wrap items-center gap-1">
                                  {[1, 2, 3, 4, 5, 6, 7].map((n) => {
                                    const done = Boolean(enr.taskCheckMap?.[`task${n}`]);
                                    return (
                                      <span
                                        key={n}
                                        className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold ${
                                          done
                                            ? 'bg-teal-600 text-white'
                                            : 'bg-slate-100 dark:bg-slate-900 text-slate-400 border border-slate-200 dark:border-slate-700'
                                        }`}
                                      >
                                        T{n}
                                      </span>
                                    );
                                  })}
                                </div>

                                <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                                  <span>Active: <strong>{formatDurationShort(enr.activeSeconds)}</strong></span>
                                  <span>Tab switches: <strong>{enr.tabSwitches || 0}</strong></span>
                                  <span>Large pastes: <strong>{enr.largePastes || 0}</strong></span>
                                </div>
                              </div>

                              {/* Student Action Buttons */}
                              <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-200/70 dark:border-slate-700/70">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingStudentUid(editingStudentUid === enr.uid ? null : enr.uid);
                                    setEditFirst(enr.firstName);
                                    setEditMiddle(enr.middleName);
                                    setEditNoMiddle(enr.noMiddleName);
                                    setEditLast(enr.lastName);
                                    setEditBatch(enr.batchNumber);
                                  }}
                                  className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 flex items-center gap-1"
                                >
                                  <Edit3 className="w-3 h-3" />
                                  <span>Edit Name / Batch</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingExpiryUid(editingExpiryUid === enr.uid ? null : enr.uid);
                                    setEditStudentExpiryLocal(toDatetimeLocalValue(enr.expiresAt.toDate()));
                                  }}
                                  className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 flex items-center gap-1"
                                >
                                  <Clock className="w-3 h-3" />
                                  <span>Edit Expiry</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => setConfirmingAction({ type: 'reset', uid: enr.uid })}
                                  className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-700 dark:text-indigo-300 flex items-center gap-1"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>Reset Progress</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() =>
                                    void instructorSetStudentFlags(enr.uid, { revoked: !enr.revoked }).then(() => {
                                      toast(enr.revoked ? `Restored ${enr.fullName}` : `Revoked ${enr.fullName}`);
                                      return refreshAll();
                                    })
                                  }
                                  className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-500/15 hover:bg-amber-500/25 text-amber-800 dark:text-amber-300"
                                >
                                  {enr.revoked ? 'Restore' : 'Revoke'}
                                </button>

                                <button
                                  type="button"
                                  onClick={() =>
                                    void instructorSetStudentFlags(enr.uid, {
                                      blocked: !enr.blocked,
                                      flagged: enr.blocked ? false : enr.flagged,
                                      flagReason: enr.blocked ? '' : enr.flagReason,
                                    }).then(() => {
                                      toast(enr.blocked ? `Unblocked ${enr.fullName}` : `Blocked ${enr.fullName}`);
                                      return refreshAll();
                                    })
                                  }
                                  className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-500/15 hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 flex items-center gap-1"
                                >
                                  <Ban className="w-3 h-3" />
                                  <span>{enr.blocked ? 'Unblock' : 'Block'}</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => setConfirmingAction({ type: 'delete', uid: enr.uid })}
                                  className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-600/15 hover:bg-rose-600/25 text-rose-700 dark:text-rose-300 flex items-center gap-1 ml-auto"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>Delete User</span>
                                </button>
                              </div>

                              {/* Inline Edit Name / Batch */}
                              {editingStudentUid === enr.uid && (
                                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 space-y-2.5">
                                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                                    <input
                                      type="text"
                                      value={editFirst}
                                      onChange={(e) => setEditFirst(e.target.value)}
                                      placeholder="First Name"
                                      className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs"
                                    />
                                    <input
                                      type="text"
                                      value={editMiddle}
                                      onChange={(e) => setEditMiddle(e.target.value)}
                                      disabled={editNoMiddle}
                                      placeholder="Middle Name"
                                      className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs disabled:opacity-50"
                                    />
                                    <input
                                      type="text"
                                      value={editLast}
                                      onChange={(e) => setEditLast(e.target.value)}
                                      placeholder="Last Name"
                                      className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs"
                                    />
                                    <input
                                      type="text"
                                      value={editBatch}
                                      onChange={(e) => setEditBatch(e.target.value)}
                                      placeholder="Batch #"
                                      className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs"
                                    />
                                  </div>
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <label className="inline-flex items-center gap-1.5 text-xs">
                                      <input
                                        type="checkbox"
                                        checked={editNoMiddle}
                                        onChange={(e) => {
                                          setEditNoMiddle(e.target.checked);
                                          if (e.target.checked) setEditMiddle('');
                                        }}
                                      />
                                      <span>No middle name</span>
                                    </label>
                                    <div className="flex gap-2">
                                      <button
                                        type="button"
                                        onClick={() => void handleSaveStudentEdit(enr)}
                                        className="px-3 py-1 rounded-lg bg-indigo-600 text-white text-xs font-bold"
                                      >
                                        Save Override
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setEditingStudentUid(null)}
                                        className="px-3 py-1 rounded-lg bg-slate-200 dark:bg-slate-700 text-xs font-bold"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              )}

                              {/* Inline Edit Expiry */}
                              {editingExpiryUid === enr.uid && (
                                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center gap-2">
                                  <input
                                    type="datetime-local"
                                    value={editStudentExpiryLocal}
                                    onChange={(e) => setEditStudentExpiryLocal(e.target.value)}
                                    className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => void handleSaveStudentExpiry(enr.uid)}
                                    className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold"
                                  >
                                    Update Expiry
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingExpiryUid(null)}
                                    className="px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 text-xs font-bold"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              )}

                              {/* Inline Reset / Delete Confirmation */}
                              {confirmingAction?.uid === enr.uid && (
                                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 flex flex-wrap items-center justify-between gap-2 text-xs">
                                  <span className="font-semibold text-rose-800 dark:text-rose-200">
                                    {confirmingAction.type === 'reset'
                                      ? `Reset all saved tasks & workspace progress for ${enr.fullName}?`
                                      : `Permanently delete ${enr.fullName}, their cloud progress, and identity lock?`}
                                  </span>
                                  <div className="flex gap-2">
                                    <button
                                      type="button"
                                      onClick={() => void handleConfirmStudentAction(enr)}
                                      className="px-3 py-1 rounded-lg bg-rose-600 text-white font-bold"
                                    >
                                      Confirm
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmingAction(null)}
                                      className="px-3 py-1 rounded-lg bg-white dark:bg-slate-800 font-bold"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
};
