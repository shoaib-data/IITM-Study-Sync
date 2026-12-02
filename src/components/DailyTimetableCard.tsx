import React, { useState, useEffect } from 'react';
import { TimetableSlot, UserCourse } from '../types';
import { Clock, Plus, X, Edit2, Trash2, Check } from 'lucide-react';

interface DailyTimetableCardProps {
  slots: TimetableSlot[];
  courses: UserCourse[];
  onAddSlot: (slot: Omit<TimetableSlot, 'id'>) => Promise<void>;
  onUpdateSlot: (slotId: string, slot: Omit<TimetableSlot, 'id'>) => Promise<void>;
  onDeleteSlot: (slotId: string) => Promise<void>;
  onClearAll?: () => Promise<void>;
  className?: string;
}

function getCurrentMinutesIST(): number {
  try {
    const formatted = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date());
    const [hStr, mStr] = formatted.split(':');
    let h = Number(hStr);
    const m = Number(mStr);
    if (h === 24) h = 0;
    if (Number.isNaN(h) || Number.isNaN(m)) return 0;
    return h * 60 + m;
  } catch {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes();
  }
}

function parseTimeToMinutes(timeStr: string): number {
  const [hStr, mStr] = (timeStr || '').split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return -1;
  return h * 60 + m;
}

function isSlotActiveNow(slot: TimetableSlot, nowMinutes: number): boolean {
  const start = parseTimeToMinutes(slot.startTime);
  const end = parseTimeToMinutes(slot.endTime);
  if (start < 0 || end < 0) return false;
  if (start === end) return false;
  if (start < end) {
    return nowMinutes >= start && nowMinutes < end;
  }
  // Overnight window (e.g., 22:00 to 01:00)
  return nowMinutes >= start || nowMinutes < end;
}

function format12HourTime(timeStr: string): string {
  const [hStr, mStr] = (timeStr || '').split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return timeStr;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${suffix}`;
}

export const DailyTimetableCard: React.FC<DailyTimetableCardProps> = ({
  slots,
  courses,
  onAddSlot,
  onUpdateSlot,
  onDeleteSlot,
  onClearAll,
  className = '',
}) => {
  const [nowMinutesIST, setNowMinutesIST] = useState<number>(() => getCurrentMinutesIST());
  const [showForm, setShowForm] = useState(false);
  const [editingSlot, setEditingSlot] = useState<TimetableSlot | null>(null);

  // Form fields
  const [startTime, setStartTime] = useState('16:00');
  const [endTime, setEndTime] = useState('18:00');
  const [title, setTitle] = useState('');
  const [selectedCourseKey, setSelectedCourseKey] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // Two-step inline delete confirmation state
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Two-step inline Clear All confirmation state
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [isClearingAll, setIsClearingAll] = useState(false);

  const activeCourses = courses.filter((c) => c.status !== 'dropped');

  // Keep live IST time fresh every 30s and on window focus/visibility
  useEffect(() => {
    const refresh = () => setNowMinutesIST(getCurrentMinutesIST());
    const interval = setInterval(refresh, 30000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  const resetForm = () => {
    setStartTime('16:00');
    setEndTime('18:00');
    setTitle('');
    setSelectedCourseKey('');
    setEditingSlot(null);
    setShowForm(false);
  };

  const handleToggleAdd = () => {
    if (showForm) {
      resetForm();
    } else {
      setEditingSlot(null);
      setStartTime('16:00');
      setEndTime('18:00');
      setTitle('');
      setSelectedCourseKey('');
      setConfirmDeleteId(null);
      setConfirmClearAll(false);
      setShowForm(true);
    }
  };

  const handleStartEdit = (slot: TimetableSlot) => {
    setConfirmDeleteId(null);
    setConfirmClearAll(false);
    setEditingSlot(slot);
    setStartTime(slot.startTime);
    setEndTime(slot.endTime);
    setTitle(slot.title);
    if (slot.courseId) {
      setSelectedCourseKey(slot.courseId);
    } else if (slot.courseName === 'General') {
      setSelectedCourseKey('general');
    } else {
      setSelectedCourseKey('');
    }
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle || !startTime || !endTime || startTime === endTime || isSaving) {
      return;
    }

    let courseId: string | undefined;
    let courseName: string | undefined;
    let courseColor: string | undefined;

    if (selectedCourseKey === 'general') {
      courseName = 'General';
    } else if (selectedCourseKey) {
      const matched = activeCourses.find(
        (c) => c.courseId === selectedCourseKey || c.id === selectedCourseKey
      );
      if (matched) {
        courseId = matched.courseId;
        courseName = matched.name;
        courseColor = matched.color;
      } else if (editingSlot && editingSlot.courseId === selectedCourseKey) {
        // Preserve course metadata if editing an older slot whose course was from a previous term
        courseId = editingSlot.courseId;
        courseName = editingSlot.courseName;
        courseColor = editingSlot.courseColor;
      }
    }

    setIsSaving(true);
    try {
      const payload: Omit<TimetableSlot, 'id'> = {
        startTime,
        endTime,
        title: trimmedTitle.slice(0, 100),
        courseId,
        courseName,
        courseColor,
        createdAt: editingSlot?.createdAt || new Date().toISOString(),
      };

      if (editingSlot) {
        await onUpdateSlot(editingSlot.id, payload);
      } else {
        await onAddSlot(payload);
      }
      resetForm();
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async (slotId: string) => {
    if (deletingId) return;
    setDeletingId(slotId);
    try {
      await onDeleteSlot(slotId);
    } finally {
      setDeletingId(null);
      setConfirmDeleteId(null);
    }
  };

  const handleConfirmClearAll = async () => {
    if (!onClearAll || isClearingAll) return;
    setIsClearingAll(true);
    try {
      await onClearAll();
      resetForm();
    } finally {
      setIsClearingAll(false);
      setConfirmClearAll(false);
    }
  };

  const sameTimeError = Boolean(startTime && endTime && startTime === endTime);

  return (
    <div
      id="daily-timetable-card"
      className={`bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 shadow-xs space-y-3.5 ${className}`}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Clock className="w-4 h-4 shrink-0 text-zinc-700 dark:text-zinc-300" />
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 truncate">
            Daily Timetable
          </h2>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {slots.length > 0 && onClearAll && !showForm && (
            confirmClearAll ? (
              <div className="flex items-center gap-1">
                <span className="text-[10px] font-semibold text-rose-600 dark:text-rose-400">
                  Clear all?
                </span>
                <button
                  type="button"
                  onClick={handleConfirmClearAll}
                  disabled={isClearingAll}
                  className="px-2 py-0.5 rounded text-[10px] font-semibold bg-rose-600 hover:bg-rose-700 text-white transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {isClearingAll ? '...' : 'Confirm'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(false)}
                  disabled={isClearingAll}
                  className="px-2 py-0.5 rounded text-[10px] font-medium bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-300 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClearAll(true)}
                className="px-2 py-1 rounded-md text-[11px] font-medium text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
              >
                Clear All
              </button>
            )
          )}

          {!confirmClearAll && (
            <button
              id="timetable-toggle-add-btn"
              type="button"
              onClick={handleToggleAdd}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                showForm
                  ? 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                  : 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 hover:bg-zinc-800 dark:hover:bg-zinc-200 shadow-2xs'
              }`}
            >
              {showForm ? (
                <>
                  <X className="w-3.5 h-3.5" />
                  <span>Close</span>
                </>
              ) : (
                <>
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Inline Add / Edit Form */}
      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="rounded-lg border border-zinc-200 dark:border-zinc-700/80 bg-zinc-50/80 dark:bg-zinc-800/50 p-3 space-y-2.5"
        >
          <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            {editingSlot ? 'Edit Time Slot' : 'New Time Slot'}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label
                htmlFor="timetable-start-time"
                className="block text-[10px] font-medium text-zinc-500 dark:text-zinc-400 mb-1"
              >
                Start Time
              </label>
              <input
                id="timetable-start-time"
                type="time"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                disabled={isSaving}
                className="w-full text-xs px-2.5 py-1.5 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 focus:outline-hidden focus:ring-2 focus:ring-zinc-400 dark:focus:ring-zinc-600"
              />
            </div>

            <div>
              <label
                htmlFor="timetable-end-time"
                className="block text-[10px] font-medium text-zinc-500 dark:text-zinc-400 mb-1"
              >
                End Time
              </label>
              <input
                id="timetable-end-time"
                type="time"
                required
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                disabled={isSaving}
                className="w-full text-xs px-2.5 py-1.5 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 focus:outline-hidden focus:ring-2 focus:ring-zinc-400 dark:focus:ring-zinc-600"
              />
            </div>
          </div>

          {sameTimeError && (
            <p className="text-[11px] text-rose-600 dark:text-rose-400">
              Start time and end time must be different.
            </p>
          )}

          <div>
            <label
              htmlFor="timetable-activity-input"
              className="block text-[10px] font-medium text-zinc-500 dark:text-zinc-400 mb-1"
            >
              Activity
            </label>
            <input
              id="timetable-activity-input"
              type="text"
              required
              maxLength={100}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={isSaving}
              placeholder="IITM Study"
              className="w-full text-xs sm:text-sm px-2.5 py-1.5 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-hidden focus:ring-2 focus:ring-zinc-400 dark:focus:ring-zinc-600"
            />
          </div>

          <div>
            <label
              htmlFor="timetable-course-select"
              className="block text-[10px] font-medium text-zinc-500 dark:text-zinc-400 mb-1"
            >
              Course / Tag (Optional)
            </label>
            <select
              id="timetable-course-select"
              value={selectedCourseKey}
              onChange={(e) => setSelectedCourseKey(e.target.value)}
              disabled={isSaving}
              className="w-full text-xs px-2.5 py-1.5 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 focus:outline-hidden focus:ring-2 focus:ring-zinc-400 dark:focus:ring-zinc-600 cursor-pointer"
            >
              <option value="">No tag</option>
              <option value="general">General</option>
              {activeCourses.map((c) => (
                <option key={c.id} value={c.courseId}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={resetForm}
              disabled={isSaving}
              className="px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-700/70 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              id="timetable-save-slot-btn"
              type="submit"
              disabled={!title.trim() || !startTime || !endTime || sameTimeError || isSaving}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 hover:bg-zinc-800 dark:hover:bg-zinc-200 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{isSaving ? 'Saving...' : editingSlot ? 'Save Changes' : 'Add Slot'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Slots List */}
      {slots.length === 0 ? (
        !showForm && (
          <div className="py-5 px-4 text-center rounded-lg bg-zinc-50/70 dark:bg-zinc-800/40 border border-dashed border-zinc-200 dark:border-zinc-800 space-y-1">
            <p className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
              No daily timetable slots yet
            </p>
            <p className="text-[11px] text-zinc-400 dark:text-zinc-500">
              Click + Add to set recurring study blocks like 4:00 PM – 6:00 PM.
            </p>
          </div>
        )
      ) : (
        <div className="space-y-2">
          {slots.map((slot) => {
            const isActive = isSlotActiveNow(slot, nowMinutesIST);
            const isConfirmingDelete = confirmDeleteId === slot.id;
            const timeLabel = `${format12HourTime(slot.startTime)} – ${format12HourTime(slot.endTime)}`;

            return (
              <div
                key={slot.id}
                className={`group rounded-lg border px-3 py-2.5 flex items-start justify-between gap-2.5 transition-colors ${
                  isConfirmingDelete
                    ? 'bg-rose-50/40 dark:bg-rose-950/15 border-rose-200 dark:border-rose-900/60'
                    : isActive
                      ? 'bg-emerald-50/70 dark:bg-emerald-950/25 border-emerald-300 dark:border-emerald-500/40'
                      : 'bg-zinc-50/70 dark:bg-zinc-950/50 border-zinc-200/90 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700'
                }`}
              >
                {/* Left & Middle: Time range + Active badge + Activity Title + Course Tag */}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`text-sm sm:text-[15px] font-semibold tabular-nums tracking-tight ${
                        isActive
                          ? 'text-emerald-700 dark:text-emerald-300'
                          : 'text-zinc-800 dark:text-zinc-200'
                      }`}
                    >
                      {timeLabel}
                    </span>

                    {isActive && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider bg-emerald-100/90 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                        Active
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100 leading-snug break-words">
                      {slot.title}
                    </span>

                    {slot.courseName && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border border-zinc-200/80 dark:border-zinc-700/80 max-w-[160px]">
                        {slot.courseColor && (
                          <span
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                            style={{ backgroundColor: slot.courseColor }}
                          />
                        )}
                        <span className="truncate">{slot.courseName}</span>
                      </span>
                    )}
                  </div>
                </div>

                {/* Right: Edit / Delete Actions (with two-step inline confirmation) */}
                <div className="shrink-0 flex items-center">
                  {isConfirmingDelete ? (
                    <div className="flex flex-col items-end gap-1">
                      <span className="text-[10px] font-semibold text-rose-600 dark:text-rose-400">
                        Delete?
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleConfirmDelete(slot.id)}
                          disabled={deletingId === slot.id}
                          className="px-2 py-0.5 rounded text-[10px] font-semibold bg-rose-600 hover:bg-rose-700 text-white transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          {deletingId === slot.id ? '...' : 'Confirm'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          disabled={deletingId === slot.id}
                          className="px-2 py-0.5 rounded text-[10px] font-medium bg-zinc-200/80 dark:bg-zinc-800 hover:bg-zinc-300/80 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 transition-colors cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-0.5 sm:opacity-75 sm:group-hover:opacity-100 transition-opacity">
                      <button
                        type="button"
                        onClick={() => handleStartEdit(slot)}
                        title="Edit slot"
                        aria-label={`Edit ${slot.title}`}
                        className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(slot.id)}
                        title="Delete slot"
                        aria-label={`Delete ${slot.title}`}
                        className="p-1.5 rounded-md text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
