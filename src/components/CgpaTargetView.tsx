import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useSaveStatus } from '../context/SaveStatusContext';
import { updateUserCgpaSettings, updateUserTermTargetCgpa } from '../lib/firestoreService';
import {
  CalendarTerm,
  CourseCatalogItem,
  FinalGrade,
  GradingConfig,
  UserCourse,
  UserProfile,
  UserTerm,
} from '../types';
import {
  computeCgpaSummary,
  computeTargetPlanner,
  computeWhatIfProjection,
  computeAfterThisTermCgpa,
  computeRequiredTermGpa,
  computeLockedGradesPlan,
} from '../lib/cgpaUtils';
import {
  Calculator,
  Target,
  TrendingUp,
  Layers,
  Sparkles,
  ArrowUpRight,
  Lock,
  RotateCcw,
  Compass,
} from 'lucide-react';

interface CgpaTargetViewProps {
  uid: string;
  userProfile: UserProfile | null;
  activeTerm: UserTerm | null;
  activeTermCourses: UserCourse[];
  archivedTerms: UserTerm[];
  termCoursesMap: Record<string, UserCourse[]>;
  loadingAllArchived: boolean;
  calendarTerms: CalendarTerm[];
  catalog: CourseCatalogItem[];
  gradingConfig: GradingConfig;
}

const WHAT_IF_GRADE_OPTIONS: FinalGrade[] = ['S', 'A', 'B', 'C', 'D', 'E'];

export const CgpaTargetView: React.FC<CgpaTargetViewProps> = ({
  uid,
  userProfile,
  activeTerm,
  activeTermCourses,
  archivedTerms,
  termCoursesMap,
  loadingAllArchived,
  calendarTerms,
  catalog,
  gradingConfig,
}) => {
  const { triggerSaving, triggerSaved, triggerError } = useSaveStatus();

  const savedTargetCgpa =
    typeof userProfile?.targetCgpa === 'number' && !Number.isNaN(userProfile.targetCgpa)
      ? userProfile.targetCgpa
      : 8.5;
  const savedTermTargetCgpa =
    typeof userProfile?.termTargetCgpa === 'number' && !Number.isNaN(userProfile.termTargetCgpa)
      ? userProfile.termTargetCgpa
      : savedTargetCgpa;
  const savedTotalCredits =
    typeof userProfile?.totalCredits === 'number' && !Number.isNaN(userProfile.totalCredits)
      ? userProfile.totalCredits
      : 142;

  const [targetCgpaInput, setTargetCgpaInput] = useState<string>(String(savedTargetCgpa));
  const [termTargetCgpaInput, setTermTargetCgpaInput] = useState<string>(String(savedTermTargetCgpa));
  const [totalCreditsInput, setTotalCreditsInput] = useState<string>(String(savedTotalCredits));

  // Sync local input state when profile updates externally
  useEffect(() => {
    setTargetCgpaInput(String(savedTargetCgpa));
  }, [savedTargetCgpa]);

  useEffect(() => {
    setTermTargetCgpaInput(String(savedTermTargetCgpa));
  }, [savedTermTargetCgpa]);

  useEffect(() => {
    setTotalCreditsInput(String(savedTotalCredits));
  }, [savedTotalCredits]);

  // Local-only Expected term GPA for "This term" section (NEVER saved to Firestore or finalGrade)
  const [expectedTermGpaInput, setExpectedTermGpaInput] = useState<string>('8.50');

  // Local-only What-If expected grades for active term courses (NEVER saved to finalGrade)
  const [expectedGrades, setExpectedGrades] = useState<Record<string, FinalGrade | ''>>({});

  // Reset expected grades when active term switches
  useEffect(() => {
    setExpectedGrades({});
  }, [activeTerm?.termId]);

  const parsedTargetCgpa = useMemo(() => {
    const n = parseFloat(targetCgpaInput);
    if (Number.isNaN(n)) return savedTargetCgpa;
    return Math.max(0, Math.min(10, n));
  }, [targetCgpaInput, savedTargetCgpa]);

  const parsedTermTargetCgpa = useMemo(() => {
    const n = parseFloat(termTargetCgpaInput);
    if (Number.isNaN(n)) return savedTermTargetCgpa;
    return Math.max(0, Math.min(10, n));
  }, [termTargetCgpaInput, savedTermTargetCgpa]);

  const parsedTotalCredits = useMemo(() => {
    const n = parseFloat(totalCreditsInput);
    if (Number.isNaN(n)) return savedTotalCredits;
    return Math.max(1, Math.min(500, Math.round(n)));
  }, [totalCreditsInput, savedTotalCredits]);

  // Debounced auto-save for Target CGPA & Total Credits
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const termTargetDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const persistSettings = async (nextTarget: number, nextCredits: number) => {
    if (!uid) return;
    triggerSaving();
    try {
      await updateUserCgpaSettings(uid, {
        targetCgpa: nextTarget,
        totalCredits: nextCredits,
      });
      triggerSaved();
    } catch (err) {
      triggerError('Failed to save target settings');
      console.error(err);
    }
  };

  const persistTermTarget = async (nextTermTarget: number) => {
    if (!uid) return;
    triggerSaving();
    try {
      await updateUserTermTargetCgpa(uid, nextTermTarget);
      triggerSaved();
    } catch (err) {
      triggerError('Failed to save this term target CGPA');
      console.error(err);
    }
  };

  const schedulePersistSettings = (rawTarget: string, rawCredits: string) => {
    if (debounceRef.current) clearTimeout(debounceRef.current);

    const t = parseFloat(rawTarget);
    const c = parseFloat(rawCredits);
    if (Number.isNaN(t) || t < 0 || t > 10 || Number.isNaN(c) || c <= 0) {
      return;
    }

    const clampedTarget = Number(Math.max(0, Math.min(10, t)).toFixed(2));
    const clampedCredits = Math.max(1, Math.min(500, Math.round(c)));

    debounceRef.current = setTimeout(() => {
      if (clampedTarget !== savedTargetCgpa || clampedCredits !== savedTotalCredits) {
        persistSettings(clampedTarget, clampedCredits);
      }
    }, 650);
  };

  const schedulePersistTermTarget = (rawTermTarget: string) => {
    if (termTargetDebounceRef.current) clearTimeout(termTargetDebounceRef.current);

    const t = parseFloat(rawTermTarget);
    if (Number.isNaN(t) || t < 0 || t > 10) {
      return;
    }

    const clampedTarget = Number(Math.max(0, Math.min(10, t)).toFixed(2));
    termTargetDebounceRef.current = setTimeout(() => {
      if (clampedTarget !== savedTermTargetCgpa) {
        persistTermTarget(clampedTarget);
      }
    }, 650);
  };

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      if (termTargetDebounceRef.current) clearTimeout(termTargetDebounceRef.current);
    };
  }, []);

  const cgpaSummary = useMemo(
    () =>
      computeCgpaSummary({
        archivedTerms,
        termCoursesMap,
        calendarTerms,
        catalog,
        gradingConfig,
        totalCredits: parsedTotalCredits,
      }),
    [archivedTerms, termCoursesMap, calendarTerms, catalog, gradingConfig, parsedTotalCredits]
  );

  const targetPlanner = useMemo(
    () =>
      computeTargetPlanner({
        targetCgpa: parsedTargetCgpa,
        totalCredits: parsedTotalCredits,
        countedCredits: cgpaSummary.countedCredits,
        countedWeightedPoints: cgpaSummary.countedWeightedPoints,
        gradingConfig,
      }),
    [
      parsedTargetCgpa,
      parsedTotalCredits,
      cgpaSummary.countedCredits,
      cgpaSummary.countedWeightedPoints,
      gradingConfig,
    ]
  );

  const visibleActiveCourses = useMemo(
    () => activeTermCourses.filter((c) => c.status !== 'dropped'),
    [activeTermCourses]
  );

  const whatIf = useMemo(
    () =>
      computeWhatIfProjection({
        countedByGroupKey: cgpaSummary.countedByGroupKey,
        currentCgpa: cgpaSummary.currentCgpa,
        activeCourses: visibleActiveCourses,
        expectedGrades,
        catalog,
        gradingConfig,
      }),
    [
      cgpaSummary.countedByGroupKey,
      cgpaSummary.currentCgpa,
      visibleActiveCourses,
      expectedGrades,
      catalog,
      gradingConfig,
    ]
  );

  const hasExpectedSelection = Object.values(expectedGrades).some((g) => Boolean(g));
  const sPoints = Number(gradingConfig.grades.S?.points ?? 10);
  const ePoints = Number(gradingConfig.grades.E?.points ?? 4);

  const requiredTermResult = useMemo(
    () =>
      computeRequiredTermGpa({
        countedByGroupKey: cgpaSummary.countedByGroupKey,
        currentCgpa: cgpaSummary.currentCgpa,
        activeCourses: visibleActiveCourses,
        targetCgpa: parsedTermTargetCgpa,
        catalog,
        gradingConfig,
      }),
    [
      cgpaSummary.countedByGroupKey,
      cgpaSummary.currentCgpa,
      visibleActiveCourses,
      parsedTermTargetCgpa,
      catalog,
      gradingConfig,
    ]
  );

  const lockedGradesPlan = useMemo(
    () =>
      computeLockedGradesPlan({
        countedByGroupKey: cgpaSummary.countedByGroupKey,
        activeCourses: visibleActiveCourses,
        expectedGrades,
        targetCgpa: parsedTermTargetCgpa,
        catalog,
        gradingConfig,
      }),
    [
      cgpaSummary.countedByGroupKey,
      visibleActiveCourses,
      expectedGrades,
      parsedTermTargetCgpa,
      catalog,
      gradingConfig,
    ]
  );

  const openCourseNamesSummary = useMemo(() => {
    const names = lockedGradesPlan.openCourses.map((c) => c.name);
    if (names.length === 0) return '';
    if (names.length === 1) return names[0];
    if (names.length === 2) return `${names[0]} and ${names[1]}`;
    return `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`;
  }, [lockedGradesPlan.openCourses]);

  const parsedExpectedTermGpa = useMemo(() => {
    const n = parseFloat(expectedTermGpaInput);
    if (Number.isNaN(n) || n < 0 || n > 10) return null;
    return n;
  }, [expectedTermGpaInput]);

  const expectedTermProjection = useMemo(() => {
    if (parsedExpectedTermGpa === null || visibleActiveCourses.length === 0) return null;
    return computeAfterThisTermCgpa({
      countedByGroupKey: cgpaSummary.countedByGroupKey,
      currentCgpa: cgpaSummary.currentCgpa,
      activeCourses: visibleActiveCourses,
      termGpa: parsedExpectedTermGpa,
      catalog,
    });
  }, [
    parsedExpectedTermGpa,
    cgpaSummary.countedByGroupKey,
    cgpaSummary.currentCgpa,
    visibleActiveCourses,
    catalog,
  ]);

  const thisTermReferenceRows = useMemo(() => {
    const basePoints = [6, 7, 8, 9, 10];
    const rows = basePoints.map((pt) => {
      const proj = computeAfterThisTermCgpa({
        countedByGroupKey: cgpaSummary.countedByGroupKey,
        currentCgpa: cgpaSummary.currentCgpa,
        activeCourses: visibleActiveCourses,
        termGpa: pt,
        catalog,
      });
      return {
        key: `gpa-${pt}`,
        label: `Term GPA ${pt.toFixed(2)}`,
        resultingCgpa: proj.resultingCgpa,
        delta: proj.delta,
        highlight: 'default' as 'default' | 'best' | 'worst',
      };
    });

    const bestProj = computeAfterThisTermCgpa({
      countedByGroupKey: cgpaSummary.countedByGroupKey,
      currentCgpa: cgpaSummary.currentCgpa,
      activeCourses: visibleActiveCourses,
      termGpa: sPoints,
      catalog,
    });
    const worstProj = computeAfterThisTermCgpa({
      countedByGroupKey: cgpaSummary.countedByGroupKey,
      currentCgpa: cgpaSummary.currentCgpa,
      activeCourses: visibleActiveCourses,
      termGpa: ePoints,
      catalog,
    });

    rows.push(
      {
        key: 'best-all-s',
        label: `Best possible (all S · ${sPoints})`,
        resultingCgpa: bestProj.resultingCgpa,
        delta: bestProj.delta,
        highlight: 'best',
      },
      {
        key: 'worst-all-e',
        label: `Worst counted case (all E · ${ePoints})`,
        resultingCgpa: worstProj.resultingCgpa,
        delta: worstProj.delta,
        highlight: 'worst',
      }
    );

    return rows;
  }, [
    cgpaSummary.countedByGroupKey,
    cgpaSummary.currentCgpa,
    visibleActiveCourses,
    catalog,
    sPoints,
    ePoints,
  ]);

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-700 dark:text-zinc-300 shrink-0">
              <Calculator className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
                  CGPA &amp; Target Planner
                </h1>
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border border-zinc-200 dark:border-zinc-700">
                  <Lock className="w-3 h-3" />
                  Private
                </span>
              </div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                Track cumulative CGPA across completed terms, model active-term scenarios, and plan your target average.
              </p>
            </div>
          </div>

          {loadingAllArchived && (
            <div className="text-xs text-zinc-400 font-medium">
              Syncing archived course grades...
            </div>
          )}
        </div>
      </div>

      {/* Top Metrics + Settings */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 shadow-xs space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Current CGPA
          </div>
          <div className="text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100 tabular-nums">
            {cgpaSummary.currentCgpa !== null ? cgpaSummary.currentCgpa.toFixed(2) : '—'}
          </div>
          <div className="text-xs text-zinc-500 dark:text-zinc-400">
            {cgpaSummary.countedAttempts.length} counted{' '}
            {cgpaSummary.countedAttempts.length === 1 ? 'course' : 'courses'}
          </div>
        </div>

        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 shadow-xs space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Credits Counted
          </div>
          <div className="text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100 tabular-nums">
            {cgpaSummary.countedCredits}
          </div>
          <div className="text-xs text-zinc-500 dark:text-zinc-400">
            Out of {parsedTotalCredits} total degree credits
          </div>
        </div>

        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 shadow-xs space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Credits Remaining
          </div>
          <div className="text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100 tabular-nums">
            {cgpaSummary.remainingCredits}
          </div>
          <div className="text-xs text-zinc-500 dark:text-zinc-400">
            {parsedTotalCredits > 0
              ? `${Math.min(100, Math.round((cgpaSummary.countedCredits / parsedTotalCredits) * 100))}% completed`
              : '—'}
          </div>
        </div>

        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 shadow-xs space-y-2.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Target Settings
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor="cgpa-target-input"
                className="text-[10px] font-medium text-zinc-500 dark:text-zinc-400 block mb-1"
              >
                Target CGPA
              </label>
              <input
                id="cgpa-target-input"
                type="number"
                min={0}
                max={10}
                step={0.05}
                value={targetCgpaInput}
                onChange={(e) => {
                  setTargetCgpaInput(e.target.value);
                  schedulePersistSettings(e.target.value, totalCreditsInput);
                }}
                className="w-full px-2.5 py-1.5 text-sm font-bold tabular-nums rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-hidden focus:ring-2 focus:ring-zinc-500"
              />
            </div>
            <div>
              <label
                htmlFor="cgpa-total-credits-input"
                className="text-[10px] font-medium text-zinc-500 dark:text-zinc-400 block mb-1"
              >
                Total Credits
              </label>
              <input
                id="cgpa-total-credits-input"
                type="number"
                min={1}
                max={500}
                step={1}
                value={totalCreditsInput}
                onChange={(e) => {
                  setTotalCreditsInput(e.target.value);
                  schedulePersistSettings(targetCgpaInput, e.target.value);
                }}
                className="w-full px-2.5 py-1.5 text-sm font-bold tabular-nums rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-hidden focus:ring-2 focus:ring-zinc-500"
              />
            </div>
          </div>
        </div>
      </div>

      {/* THIS TERM SECTION */}
      <section
        aria-labelledby="this-term-heading"
        className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 shadow-xs space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <Compass className="w-4 h-4 text-emerald-500 shrink-0" />
            <h2 id="this-term-heading" className="text-base font-bold text-zinc-900 dark:text-zinc-100">
              This term
            </h2>
            {activeTerm && (
              <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border border-zinc-200 dark:border-zinc-700">
                {activeTerm.termName}
              </span>
            )}
          </div>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
            Private planning only — does not change any saved grades.
          </p>
        </div>

        {/* Facts at the top */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-3.5 rounded-lg bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between sm:block">
            <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              Current CGPA
            </div>
            <div className="text-xl font-bold text-zinc-900 dark:text-zinc-100 tabular-nums sm:mt-0.5">
              {cgpaSummary.currentCgpa !== null ? cgpaSummary.currentCgpa.toFixed(2) : '—'}
            </div>
          </div>

          <div className="p-3.5 rounded-lg bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between sm:block">
            <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              Credits counted so far
            </div>
            <div className="text-xl font-bold text-zinc-900 dark:text-zinc-100 tabular-nums sm:mt-0.5">
              {cgpaSummary.countedCredits}
            </div>
          </div>

          <div className="p-3.5 rounded-lg bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between sm:block">
            <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              Active term credits
            </div>
            <div className="sm:mt-0.5 flex items-baseline gap-2">
              <span className="text-xl font-bold text-zinc-900 dark:text-zinc-100 tabular-nums">
                {requiredTermResult.activeTermCredits}
              </span>
              {requiredTermResult.retakeCount > 0 && (
                <span className="text-[11px] text-amber-600 dark:text-amber-400 font-medium">
                  ({requiredTermResult.retakeCount} retake{requiredTermResult.retakeCount === 1 ? '' : 's'})
                </span>
              )}
            </div>
          </div>
        </div>

        {!activeTerm || visibleActiveCourses.length === 0 ? (
          <div className="p-6 rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 text-center text-xs text-zinc-500 dark:text-zinc-400">
            {activeTerm
              ? 'No active courses enrolled in this term yet.'
              : 'Start an active term to plan your term GPA target and resulting CGPA.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* 1. TARGET -> REQUIRED TERM GPA */}
            <div className="p-5 rounded-xl bg-zinc-50/70 dark:bg-zinc-800/40 border border-zinc-200 dark:border-zinc-800 space-y-4">
              <div className="text-xs font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
                1. Target &rarr; Required Term GPA
              </div>

              <div>
                <label
                  htmlFor="this-term-target-cgpa-input"
                  className="text-xs font-medium text-zinc-600 dark:text-zinc-400 block mb-1.5"
                >
                  Target CGPA after this term
                </label>
                <input
                  id="this-term-target-cgpa-input"
                  type="number"
                  min={0}
                  max={10}
                  step={0.01}
                  value={termTargetCgpaInput}
                  onChange={(e) => {
                    setTermTargetCgpaInput(e.target.value);
                    schedulePersistTermTarget(e.target.value);
                  }}
                  className="w-full sm:w-44 px-3 py-2 text-sm font-bold tabular-nums rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 focus:outline-hidden focus:ring-2 focus:ring-zinc-500"
                />
              </div>

              <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-1.5">
                {requiredTermResult.status === 'secured' ? (
                  <>
                    <div className="text-base font-bold text-emerald-600 dark:text-emerald-400">
                      Already secured
                    </div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      Even a term GPA of 0.00 keeps your resulting CGPA at or above{' '}
                      <span className="font-semibold tabular-nums">
                        {parsedTermTargetCgpa.toFixed(2)}
                      </span>
                      .
                    </p>
                  </>
                ) : requiredTermResult.status === 'unreachable' ? (
                  <>
                    <div className="text-sm font-bold text-rose-600 dark:text-rose-400">
                      Not reachable this term. Best possible CGPA after this term:{' '}
                      <span className="tabular-nums">
                        {requiredTermResult.bestPossibleCgpa !== null
                          ? requiredTermResult.bestPossibleCgpa.toFixed(2)
                          : '—'}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      Even a 10.00 term GPA cannot reach {parsedTermTargetCgpa.toFixed(2)} this term.
                    </p>
                  </>
                ) : (
                  <>
                    <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      To reach CGPA{' '}
                      <span className="font-bold tabular-nums">
                        {parsedTermTargetCgpa.toFixed(2)}
                      </span>{' '}
                      you need a term GPA of{' '}
                      <span className="text-lg font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {requiredTermResult.requiredTermGpa?.toFixed(2)}
                      </span>
                    </div>
                    {requiredTermResult.nearestGradesLabel && (
                      <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                        {requiredTermResult.nearestGradesLabel}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* 2. TERM GPA -> RESULTING CGPA */}
            <div className="p-5 rounded-xl bg-zinc-50/70 dark:bg-zinc-800/40 border border-zinc-200 dark:border-zinc-800 space-y-4">
              <div className="text-xs font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
                2. Term GPA &rarr; Resulting CGPA
              </div>

              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div>
                  <label
                    htmlFor="this-term-expected-gpa-input"
                    className="text-xs font-medium text-zinc-600 dark:text-zinc-400 block mb-1.5"
                  >
                    Expected term GPA
                  </label>
                  <input
                    id="this-term-expected-gpa-input"
                    type="number"
                    min={0}
                    max={10}
                    step={0.01}
                    value={expectedTermGpaInput}
                    onChange={(e) => setExpectedTermGpaInput(e.target.value)}
                    className="w-full sm:w-44 px-3 py-2 text-sm font-bold tabular-nums rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 focus:outline-hidden focus:ring-2 focus:ring-zinc-500"
                  />
                </div>

                <div className="p-3 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between sm:block sm:text-right min-w-[150px]">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    Resulting CGPA
                  </div>
                  <div className="flex items-baseline justify-end gap-1.5 sm:mt-0.5">
                    <span className="text-xl font-bold text-zinc-900 dark:text-zinc-100 tabular-nums">
                      {expectedTermProjection?.resultingCgpa !== null &&
                      expectedTermProjection?.resultingCgpa !== undefined
                        ? expectedTermProjection.resultingCgpa.toFixed(2)
                        : '—'}
                    </span>
                    {expectedTermProjection?.delta !== null &&
                      expectedTermProjection?.delta !== undefined && (
                        <span
                          className={`text-xs font-bold tabular-nums ${
                            expectedTermProjection.delta > 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : expectedTermProjection.delta < 0
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-zinc-500 dark:text-zinc-400'
                          }`}
                        >
                          {expectedTermProjection.delta > 0
                            ? `+${expectedTermProjection.delta.toFixed(2)}`
                            : expectedTermProjection.delta.toFixed(2)}
                        </span>
                      )}
                  </div>
                </div>
              </div>

              {/* Compact reference table */}
              <div className="overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/60">
                      <th className="px-3 py-2 font-semibold text-zinc-600 dark:text-zinc-300">
                        Scenario
                      </th>
                      <th className="px-3 py-2 text-right font-semibold text-zinc-600 dark:text-zinc-300">
                        Resulting CGPA
                      </th>
                      <th className="px-3 py-2 text-right font-semibold text-zinc-600 dark:text-zinc-300">
                        Change
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                    {thisTermReferenceRows.map((row) => (
                      <tr
                        key={row.key}
                        className={
                          row.highlight === 'best'
                            ? 'bg-emerald-500/5'
                            : row.highlight === 'worst'
                              ? 'bg-rose-500/5'
                              : ''
                        }
                      >
                        <td className="px-3 py-2 font-medium text-zinc-800 dark:text-zinc-200">
                          {row.label}
                        </td>
                        <td className="px-3 py-2 text-right font-bold tabular-nums text-zinc-900 dark:text-zinc-100">
                          {row.resultingCgpa !== null ? row.resultingCgpa.toFixed(2) : '—'}
                        </td>
                        <td
                          className={`px-3 py-2 text-right font-semibold tabular-nums ${
                            row.delta === null
                              ? 'text-zinc-400'
                              : row.delta > 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : row.delta < 0
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-zinc-500 dark:text-zinc-400'
                          }`}
                        >
                          {row.delta === null
                            ? '—'
                            : row.delta > 0
                              ? `+${row.delta.toFixed(2)}`
                              : row.delta.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Target Planner + Breakdown by Level */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Target Planner Card */}
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Target className="w-4 h-4 text-emerald-500" />
              <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
                Target Planner
              </h2>
            </div>
            <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 tabular-nums">
              Target: {parsedTargetCgpa.toFixed(2)}
            </span>
          </div>

          <div className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-800 space-y-2">
            {targetPlanner.status === 'completed' ? (
              <>
                <div className="text-lg font-bold text-zinc-900 dark:text-zinc-100">
                  All {parsedTotalCredits} credits accounted for
                </div>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  You have {cgpaSummary.countedCredits} counted credits, meeting your configured degree credit total.
                </p>
              </>
            ) : targetPlanner.status === 'unreachable' ? (
              <>
                <div className="text-lg font-bold text-rose-600 dark:text-rose-400">
                  Not reachable with the current credits
                </div>
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  Reaching {parsedTargetCgpa.toFixed(2)} would require an average of{' '}
                  <span className="font-semibold tabular-nums">
                    {targetPlanner.neededAvg?.toFixed(2)}
                  </span>{' '}
                  over your remaining {cgpaSummary.remainingCredits} credits (above the max grade point of{' '}
                  {targetPlanner.sPoints}).
                </p>
              </>
            ) : targetPlanner.status === 'secured' ? (
              <>
                <div className="text-lg font-bold text-emerald-600 dark:text-emerald-400">
                  Already secured
                </div>
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  Even earning the lowest passing grade ({targetPlanner.lowestPassingPoints} pts) across your remaining{' '}
                  {cgpaSummary.remainingCredits} credits keeps you at or above {parsedTargetCgpa.toFixed(2)}.
                </p>
              </>
            ) : (
              <>
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl font-bold text-zinc-900 dark:text-zinc-100 tabular-nums">
                    {targetPlanner.neededAvg?.toFixed(2)}
                  </span>
                  <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    required average grade points
                  </span>
                </div>
                <p className="text-xs text-zinc-700 dark:text-zinc-300">
                  You need an average of{' '}
                  <span className="font-semibold tabular-nums">
                    {targetPlanner.neededAvg?.toFixed(2)}
                  </span>{' '}
                  on your remaining{' '}
                  <span className="font-semibold tabular-nums">
                    {cgpaSummary.remainingCredits}
                  </span>{' '}
                  credits
                </p>
              </>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="p-3.5 rounded-lg bg-zinc-50 dark:bg-zinc-800/40 border border-zinc-200 dark:border-zinc-800">
              <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                If all remaining are S ({targetPlanner.sPoints})
              </div>
              <div className="text-xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
                {targetPlanner.maxCgpaWithS !== null ? targetPlanner.maxCgpaWithS.toFixed(2) : '—'}
              </div>
            </div>
            <div className="p-3.5 rounded-lg bg-zinc-50 dark:bg-zinc-800/40 border border-zinc-200 dark:border-zinc-800">
              <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                If all remaining are A ({targetPlanner.aPoints})
              </div>
              <div className="text-xl font-bold text-zinc-900 dark:text-zinc-100 tabular-nums mt-0.5">
                {targetPlanner.maxCgpaWithA !== null ? targetPlanner.maxCgpaWithA.toFixed(2) : '—'}
              </div>
            </div>
          </div>
        </div>

        {/* Breakdown by Level Card */}
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 shadow-xs space-y-4">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-zinc-500 dark:text-zinc-400" />
            <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
              Breakdown by Level
            </h2>
          </div>

          <div className="space-y-2.5">
            {cgpaSummary.levelBreakdown.map((lvl) => (
              <div
                key={lvl.level}
                className="flex items-center justify-between p-3 rounded-lg bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-800"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                    {lvl.level}
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                    {lvl.credits} credits &middot; {lvl.courseCount}{' '}
                    {lvl.courseCount === 1 ? 'course' : 'courses'}
                  </div>
                </div>
                <div className="text-right shrink-0 pl-3">
                  <div className="text-base font-bold text-zinc-900 dark:text-zinc-100 tabular-nums">
                    {lvl.cgpa !== null ? lvl.cgpa.toFixed(2) : '—'}
                  </div>
                  <div className="text-[10px] text-zinc-400 uppercase font-medium">Level CGPA</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* What-If Simulator + Improvement Opportunities */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* What-If for Active Term */}
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 shadow-xs space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-500" />
                <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
                  What-If for Active Term
                </h2>
              </div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                {activeTerm
                  ? `${activeTerm.termName} — local simulation only (not saved to final grades).`
                  : 'Start an active term to simulate expected grades.'}
              </p>
            </div>

            {activeTerm && visibleActiveCourses.length > 0 && (
              <button
                type="button"
                id="what-if-reset-btn"
                onClick={() => setExpectedGrades({})}
                disabled={!hasExpectedSelection}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-zinc-600 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg transition-colors shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            )}
          </div>

          {!activeTerm || visibleActiveCourses.length === 0 ? (
            <div className="p-6 rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 text-center text-xs text-zinc-500 dark:text-zinc-400">
              {activeTerm
                ? 'No active courses enrolled in this term yet.'
                : 'No active term found.'}
            </div>
          ) : (
            <>
              <div className="space-y-2.5">
                {whatIf.details.map((row) => (
                  <div
                    key={row.courseId}
                    className="flex items-center justify-between gap-3 p-3 rounded-lg bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-800"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                          {row.name}
                        </span>
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-zinc-200/70 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 tabular-nums shrink-0">
                          {row.credits} cr
                        </span>
                        {row.isRetake && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 shrink-0">
                            Retake (Prior: {row.priorGrade})
                          </span>
                        )}
                        {row.expectedGrade && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 shrink-0">
                            <Lock className="w-2.5 h-2.5" />
                            Locked
                          </span>
                        )}
                      </div>
                      {row.isRetake && row.expectedGrade && row.priorPoints !== undefined && (
                        <div className="text-[10px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                          Uses higher grade points: {row.effectivePoints} pts
                        </div>
                      )}
                    </div>

                    <select
                      aria-label={`Expected grade for ${row.name}`}
                      value={row.expectedGrade}
                      onChange={(e) =>
                        setExpectedGrades((prev) => ({
                          ...prev,
                          [row.courseId]: e.target.value as FinalGrade | '',
                        }))
                      }
                      className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 focus:outline-hidden focus:ring-2 focus:ring-zinc-500 shrink-0 cursor-pointer"
                    >
                      <option value="">Expected Grade</option>
                      {WHAT_IF_GRADE_OPTIONS.map((g) => (
                        <option key={g} value={g}>
                          {g} ({gradingConfig.grades[g]?.points ?? 0})
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>

              {/* Target plan box (locked-grades planner) */}
              <div
                id="what-if-target-plan-box"
                className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-800 space-y-3"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
                    Target plan
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                    Target: {parsedTermTargetCgpa.toFixed(2)}
                    {requiredTermResult.requiredTermGpa !== null &&
                    requiredTermResult.status === 'ok'
                      ? ` · Term GPA needed: ${requiredTermResult.requiredTermGpa.toFixed(2)}`
                      : ''}
                  </div>
                </div>

                {lockedGradesPlan.status === 'all_locked' ? (
                  <div className="space-y-1">
                    <div
                      className={`text-xs font-semibold ${
                        lockedGradesPlan.lockedOnlyReachesTarget
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {lockedGradesPlan.lockedOnlyReachesTarget
                        ? `Target reached with locked grades (CGPA ${lockedGradesPlan.lockedOnlyCgpa?.toFixed(2) ?? '—'})`
                        : `Locked grades give CGPA ${lockedGradesPlan.lockedOnlyCgpa?.toFixed(2) ?? '—'} (below target ${parsedTermTargetCgpa.toFixed(2)})`}
                    </div>
                  </div>
                ) : lockedGradesPlan.status === 'unreachable' ? (
                  <div className="text-sm font-bold text-rose-600 dark:text-rose-400">
                    Not possible with these locked grades
                  </div>
                ) : lockedGradesPlan.status === 'secured' ? (
                  <div className="space-y-0.5">
                    <div className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
                      Already secured
                    </div>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      Your open course{lockedGradesPlan.openCourses.length === 1 ? '' : 's'} (
                      {lockedGradesPlan.openCredits} credits) can reach CGPA{' '}
                      <span className="font-semibold tabular-nums">
                        {parsedTermTargetCgpa.toFixed(2)}
                      </span>{' '}
                      with the lowest passing grade.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <p className="text-xs text-zinc-800 dark:text-zinc-200 leading-relaxed">
                      To reach CGPA{' '}
                      <span className="font-bold tabular-nums">
                        {parsedTermTargetCgpa.toFixed(2)}
                      </span>{' '}
                      you need an average of{' '}
                      <span className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {lockedGradesPlan.neededAvg?.toFixed(2)}
                      </span>{' '}
                      on <span className="font-medium">{openCourseNamesSummary}</span> (
                      <span className="tabular-nums">{lockedGradesPlan.openCredits}</span>{' '}
                      {lockedGradesPlan.openCredits === 1 ? 'credit' : 'credits'})
                    </p>
                    {lockedGradesPlan.nearestGradesLabel && (
                      <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                        {lockedGradesPlan.nearestGradesLabel}
                      </div>
                    )}
                  </div>
                )}

                {/* Suggested grade plans (hidden when no open courses or unreachable) */}
                {lockedGradesPlan.openCourses.length > 0 &&
                  lockedGradesPlan.status !== 'unreachable' &&
                  lockedGradesPlan.suggestedPlans.length > 0 && (
                    <div className="pt-2.5 border-t border-zinc-200/80 dark:border-zinc-700/70 space-y-2">
                      <div className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">
                        Suggested grade plans
                      </div>
                      <div className="space-y-1.5">
                        {lockedGradesPlan.suggestedPlans.map((plan, pIdx) => (
                          <div
                            key={`suggested-plan-${pIdx}`}
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800"
                          >
                            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                              {plan.assignments.map((a) => (
                                <span
                                  key={`${pIdx}-${a.courseId}`}
                                  title={`${a.name} (${a.credits} cr): ${a.grade}`}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700 max-w-full"
                                >
                                  <span className="truncate max-w-[150px]">{a.name}:</span>
                                  <strong className="font-bold text-zinc-900 dark:text-zinc-100 shrink-0">
                                    {a.grade}
                                  </strong>
                                </span>
                              ))}
                            </div>
                            <span className="text-[10px] font-semibold text-zinc-500 dark:text-zinc-400 tabular-nums shrink-0">
                              CGPA {plan.resultingCgpa.toFixed(2)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
              </div>

              <div className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-800/70 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-4">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    Projected CGPA After Term
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-nums">
                    {whatIf.projectedCredits} projected credits counted
                  </div>
                </div>
                <div className="text-right">
                  <div className="flex items-baseline justify-end gap-2">
                    <span className="text-2xl font-bold text-zinc-900 dark:text-zinc-100 tabular-nums">
                      {whatIf.projectedCgpa !== null ? whatIf.projectedCgpa.toFixed(2) : '—'}
                    </span>
                    {whatIf.hasAnySelection && whatIf.delta !== null && (
                      <span
                        className={`text-xs font-bold tabular-nums ${
                          whatIf.delta > 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : whatIf.delta < 0
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-zinc-500 dark:text-zinc-400'
                        }`}
                      >
                        {whatIf.delta > 0 ? `+${whatIf.delta.toFixed(2)}` : whatIf.delta.toFixed(2)}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Improvement Opportunities */}
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-500" />
              <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
                Improvement Opportunities
              </h2>
            </div>
            <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
              If improved to S ({sPoints} pts)
            </span>
          </div>

          {cgpaSummary.improvementOpportunities.length === 0 ? (
            <div className="p-6 rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 text-center text-xs text-zinc-500 dark:text-zinc-400">
              {cgpaSummary.countedAttempts.length === 0
                ? 'Add completed courses with final grades to see retake impact.'
                : 'All counted courses are already at grade S!'}
            </div>
          ) : (
            <div className="space-y-2.5">
              {cgpaSummary.improvementOpportunities.map((item) => (
                <div
                  key={`${item.termId}-${item.courseId}`}
                  className="flex items-center justify-between gap-3 p-3 rounded-lg bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-800"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                      {item.courseName}
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 flex items-center gap-2 flex-wrap">
                      <span>{item.termName}</span>
                      <span>&middot;</span>
                      <span className="tabular-nums">{item.credits} cr</span>
                      <span>&middot;</span>
                      <span>
                        Current: <strong className="text-zinc-700 dark:text-zinc-200">{item.currentGrade}</strong> ({item.currentPoints} pts)
                      </span>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 text-xs font-bold tabular-nums">
                      <ArrowUpRight className="w-3.5 h-3.5" />
                      +{item.cgpaGain.toFixed(2)} CGPA
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
