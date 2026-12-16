import {
  CalendarTerm,
  CourseCatalogItem,
  FinalGrade,
  GradingConfig,
  UserCourse,
  UserLevel,
  UserTerm,
} from '../types';
import { DEFAULT_GRADING_CONFIG, USER_LEVELS } from './constants';

export function normalizeCourseName(name: string): string {
  return (name || '').toLowerCase().replace(/\s+/g, '');
}

export function resolveCourseCredits(
  course: Pick<UserCourse, 'courseId' | 'name' | 'credits'>,
  catalog: CourseCatalogItem[]
): number {
  if (typeof course.credits === 'number' && !Number.isNaN(course.credits) && course.credits >= 0) {
    return course.credits;
  }
  const byId = catalog.find((c) => c.id === course.courseId);
  if (byId && typeof byId.credits === 'number' && !Number.isNaN(byId.credits)) {
    return byId.credits;
  }
  const norm = normalizeCourseName(course.name);
  const byName = catalog.find((c) => normalizeCourseName(c.name) === norm);
  if (byName && typeof byName.credits === 'number' && !Number.isNaN(byName.credits)) {
    return byName.credits;
  }
  return 4;
}

export function getCourseGroupKey(
  course: Pick<UserCourse, 'courseId' | 'name'>,
  catalog: CourseCatalogItem[]
): string {
  const cid = (course.courseId || '').trim();
  const isManual = !cid || cid.startsWith('hist-');

  if (!isManual) {
    return `cat:${cid}`;
  }

  const norm = normalizeCourseName(course.name);
  const matchedCatalog = catalog.find((c) => normalizeCourseName(c.name) === norm);
  if (matchedCatalog) {
    return `cat:${matchedCatalog.id}`;
  }
  return `manual:${norm}`;
}

export function getTermChronologyTimestamp(
  term: UserTerm,
  calendarTerms: CalendarTerm[]
): number {
  const matchedCal = calendarTerms.find(
    (c) => c.termId === term.calendarId || c.termId === term.termId
  );
  if (matchedCal?.startDate) {
    const parsed = Date.parse(matchedCal.startDate);
    if (!Number.isNaN(parsed)) return parsed;
  }

  const label = `${term.calendarId || ''} ${term.termName || ''}`.toLowerCase();
  const match = label.match(/\b(jan(?:uary)?|may|sep(?:t|tember)?)\s*[-/]?\s*(\d{4})\b/);
  if (match) {
    const monStr = match[1];
    const year = parseInt(match[2], 10);
    const month = monStr.startsWith('jan') ? 0 : monStr.startsWith('may') ? 4 : 8;
    return Date.UTC(year, month, 1);
  }

  const created = Date.parse(term.createdAt || '');
  return Number.isNaN(created) ? 0 : created;
}

export interface CountedCourseAttempt {
  groupKey: string;
  termId: string;
  termName: string;
  course: UserCourse;
  grade: FinalGrade;
  points: number;
  credits: number;
  level: UserLevel;
  chronologyTs: number;
}

export interface LevelCgpaBreakdown {
  level: UserLevel;
  credits: number;
  weightedPoints: number;
  courseCount: number;
  cgpa: number | null;
}

export interface ImprovementOpportunity {
  groupKey: string;
  termId: string;
  termName: string;
  courseId: string;
  courseName: string;
  level: UserLevel;
  currentGrade: FinalGrade;
  currentPoints: number;
  credits: number;
  cgpaGain: number;
}

export interface CgpaSummaryResult {
  currentCgpa: number | null;
  countedCredits: number;
  countedWeightedPoints: number;
  remainingCredits: number;
  countedAttempts: CountedCourseAttempt[];
  countedByGroupKey: Record<string, CountedCourseAttempt>;
  supersededKeys: Set<string>; // `${termId}::${course.id}`
  levelBreakdown: LevelCgpaBreakdown[];
  improvementOpportunities: ImprovementOpportunity[];
}

export function makeAttemptKey(termId: string, courseDocId: string): string {
  return `${termId}::${courseDocId}`;
}

export function computeCgpaSummary(params: {
  archivedTerms: UserTerm[];
  termCoursesMap: Record<string, UserCourse[]>;
  calendarTerms: CalendarTerm[];
  catalog: CourseCatalogItem[];
  gradingConfig?: GradingConfig | null;
  totalCredits: number;
}): CgpaSummaryResult {
  const {
    archivedTerms,
    termCoursesMap,
    calendarTerms,
    catalog,
    totalCredits,
  } = params;
  const grading = params.gradingConfig || DEFAULT_GRADING_CONFIG;

  interface CandidateAttempt {
    groupKey: string;
    term: UserTerm;
    course: UserCourse;
    grade: FinalGrade;
    points: number;
    counts: boolean;
    credits: number;
    chronologyTs: number;
    termCreatedAtTs: number;
  }

  const groups: Record<string, CandidateAttempt[]> = {};

  for (const term of archivedTerms) {
    if (term.isActive) continue;
    const courses = termCoursesMap[term.termId] || [];
    const chronologyTs = getTermChronologyTimestamp(term, calendarTerms);
    const termCreatedAtTs = Date.parse(term.createdAt || '') || 0;

    for (const course of courses) {
      if (course.status === 'dropped') continue;
      if (!course.finalGrade) continue;

      const grade = course.finalGrade;
      const gradeCfg = grading.grades[grade] || DEFAULT_GRADING_CONFIG.grades[grade];
      if (!gradeCfg) continue;

      const groupKey = getCourseGroupKey(course, catalog);
      const credits = resolveCourseCredits(course, catalog);

      if (!groups[groupKey]) {
        groups[groupKey] = [];
      }

      groups[groupKey].push({
        groupKey,
        term,
        course,
        grade,
        points: Number(gradeCfg.points) || 0,
        counts: Boolean(gradeCfg.counts),
        credits,
        chronologyTs,
        termCreatedAtTs,
      });
    }
  }

  const countedAttempts: CountedCourseAttempt[] = [];
  const countedByGroupKey: Record<string, CountedCourseAttempt> = {};
  const supersededKeys = new Set<string>();

  for (const [groupKey, attempts] of Object.entries(groups)) {
    const countingAttempts = attempts.filter((a) => a.counts);
    if (countingAttempts.length === 0) {
      // No counting attempt (e.g., only an 'I' grade so far); excluded from CGPA and not superseded.
      continue;
    }

    // Highest grade points wins; on a tie, latest attempt counts.
    countingAttempts.sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      if (b.chronologyTs !== a.chronologyTs) return b.chronologyTs - a.chronologyTs;
      return b.termCreatedAtTs - a.termCreatedAtTs;
    });

    const winner = countingAttempts[0];
    const counted: CountedCourseAttempt = {
      groupKey,
      termId: winner.term.termId,
      termName: winner.term.termName,
      course: winner.course,
      grade: winner.grade,
      points: winner.points,
      credits: winner.credits,
      level: winner.course.level || 'Foundation',
      chronologyTs: winner.chronologyTs,
    };

    countedAttempts.push(counted);
    countedByGroupKey[groupKey] = counted;

    // Mark every other attempt of the same course as superseded
    for (const att of attempts) {
      if (
        att.term.termId !== winner.term.termId ||
        att.course.id !== winner.course.id
      ) {
        supersededKeys.add(makeAttemptKey(att.term.termId, att.course.id));
      }
    }
  }

  let countedCredits = 0;
  let countedWeightedPoints = 0;

  for (const att of countedAttempts) {
    countedCredits += att.credits;
    countedWeightedPoints += att.credits * att.points;
  }

  const currentCgpa =
    countedCredits > 0 ? Number((countedWeightedPoints / countedCredits).toFixed(2)) : null;
  const remainingCredits = Math.max(0, totalCredits - countedCredits);

  const levelBreakdown: LevelCgpaBreakdown[] = USER_LEVELS.map((lvl) => {
    const matching = countedAttempts.filter((a) => a.level === lvl);
    const credits = matching.reduce((acc, a) => acc + a.credits, 0);
    const weightedPoints = matching.reduce((acc, a) => acc + a.credits * a.points, 0);
    return {
      level: lvl,
      credits,
      weightedPoints,
      courseCount: matching.length,
      cgpa: credits > 0 ? Number((weightedPoints / credits).toFixed(2)) : null,
    };
  });

  const sPoints = Number(grading.grades.S?.points ?? 10);
  const improvementOpportunities: ImprovementOpportunity[] = countedAttempts
    .filter((att) => att.grade !== 'S' && att.points < sPoints && att.credits > 0)
    .map((att) => ({
      groupKey: att.groupKey,
      termId: att.termId,
      termName: att.termName,
      courseId: att.course.id,
      courseName: att.course.name,
      level: att.level,
      currentGrade: att.grade,
      currentPoints: att.points,
      credits: att.credits,
      cgpaGain: totalCredits > 0 ? (att.credits * (sPoints - att.points)) / totalCredits : 0,
    }))
    .sort((a, b) => {
      if (a.currentPoints !== b.currentPoints) return a.currentPoints - b.currentPoints;
      return b.cgpaGain - a.cgpaGain;
    })
    .slice(0, 5);

  return {
    currentCgpa,
    countedCredits,
    countedWeightedPoints,
    remainingCredits,
    countedAttempts,
    countedByGroupKey,
    supersededKeys,
    levelBreakdown,
    improvementOpportunities,
  };
}

export interface TargetPlannerResult {
  neededAvg: number | null;
  status: 'ok' | 'secured' | 'unreachable' | 'completed';
  maxCgpaWithS: number | null;
  maxCgpaWithA: number | null;
  sPoints: number;
  aPoints: number;
  lowestPassingPoints: number;
}

export function computeTargetPlanner(params: {
  targetCgpa: number;
  totalCredits: number;
  countedCredits: number;
  countedWeightedPoints: number;
  gradingConfig?: GradingConfig | null;
}): TargetPlannerResult {
  const { targetCgpa, totalCredits, countedCredits, countedWeightedPoints } = params;
  const grading = params.gradingConfig || DEFAULT_GRADING_CONFIG;

  const sPoints = Number(grading.grades.S?.points ?? 10);
  const aPoints = Number(grading.grades.A?.points ?? 9);

  const countingPoints = Object.values(grading.grades)
    .filter((g) => g.counts)
    .map((g) => Number(g.points));
  const lowestPassingPoints = countingPoints.length > 0 ? Math.min(...countingPoints) : 4;

  const remainingCredits = totalCredits - countedCredits;
  const effectiveDenominator = Math.max(totalCredits, countedCredits);

  const maxCgpaWithS =
    effectiveDenominator > 0
      ? Number(
          (
            (countedWeightedPoints + Math.max(0, remainingCredits) * sPoints) /
            effectiveDenominator
          ).toFixed(2)
        )
      : null;

  const maxCgpaWithA =
    effectiveDenominator > 0
      ? Number(
          (
            (countedWeightedPoints + Math.max(0, remainingCredits) * aPoints) /
            effectiveDenominator
          ).toFixed(2)
        )
      : null;

  if (remainingCredits <= 0) {
    return {
      neededAvg: null,
      status: 'completed',
      maxCgpaWithS,
      maxCgpaWithA,
      sPoints,
      aPoints,
      lowestPassingPoints,
    };
  }

  const neededAvg = (targetCgpa * totalCredits - countedWeightedPoints) / remainingCredits;

  let status: TargetPlannerResult['status'] = 'ok';
  if (neededAvg > sPoints) {
    status = 'unreachable';
  } else if (neededAvg <= lowestPassingPoints) {
    status = 'secured';
  }

  return {
    neededAvg: Number(neededAvg.toFixed(2)),
    status,
    maxCgpaWithS,
    maxCgpaWithA,
    sPoints,
    aPoints,
    lowestPassingPoints,
  };
}

export interface WhatIfCourseDetail {
  courseId: string;
  name: string;
  credits: number;
  expectedGrade: FinalGrade | '';
  isRetake: boolean;
  priorGrade?: FinalGrade;
  priorPoints?: number;
  effectivePoints?: number;
}

export interface WhatIfProjectionResult {
  projectedCgpa: number | null;
  projectedCredits: number;
  projectedWeightedPoints: number;
  delta: number | null;
  hasAnySelection: boolean;
  details: WhatIfCourseDetail[];
}

export function computeWhatIfProjection(params: {
  countedByGroupKey: Record<string, CountedCourseAttempt>;
  currentCgpa: number | null;
  activeCourses: UserCourse[];
  expectedGrades: Record<string, FinalGrade | ''>;
  catalog: CourseCatalogItem[];
  gradingConfig?: GradingConfig | null;
}): WhatIfProjectionResult {
  const {
    countedByGroupKey,
    currentCgpa,
    activeCourses,
    expectedGrades,
    catalog,
  } = params;
  const grading = params.gradingConfig || DEFAULT_GRADING_CONFIG;

  // Start with a shallow copy of existing counted courses
  const projectedMap: Record<string, { credits: number; points: number }> = {};
  for (const [k, att] of Object.entries(countedByGroupKey)) {
    projectedMap[k] = { credits: att.credits, points: att.points };
  }

  let hasAnySelection = false;
  const details: WhatIfCourseDetail[] = [];

  for (const course of activeCourses) {
    if (course.status === 'dropped') continue;
    const credits = resolveCourseCredits(course, catalog);
    const groupKey = getCourseGroupKey(course, catalog);
    const prior = countedByGroupKey[groupKey];
    const expectedGrade = expectedGrades[course.id] || '';

    let effectivePoints: number | undefined;
    if (expectedGrade) {
      const cfg = grading.grades[expectedGrade];
      if (cfg && cfg.counts) {
        hasAnySelection = true;
        const expectedPts = Number(cfg.points) || 0;
        if (prior) {
          effectivePoints = Math.max(prior.points, expectedPts);
          projectedMap[groupKey] = {
            credits: expectedPts > prior.points ? credits : prior.credits,
            points: effectivePoints,
          };
        } else {
          effectivePoints = expectedPts;
          projectedMap[groupKey] = {
            credits,
            points: expectedPts,
          };
        }
      }
    }

    details.push({
      courseId: course.id,
      name: course.name,
      credits,
      expectedGrade,
      isRetake: Boolean(prior),
      priorGrade: prior?.grade,
      priorPoints: prior?.points,
      effectivePoints,
    });
  }

  let projectedCredits = 0;
  let projectedWeightedPoints = 0;
  for (const item of Object.values(projectedMap)) {
    projectedCredits += item.credits;
    projectedWeightedPoints += item.credits * item.points;
  }

  const projectedCgpa =
    projectedCredits > 0 ? Number((projectedWeightedPoints / projectedCredits).toFixed(2)) : null;

  const delta =
    projectedCgpa !== null && currentCgpa !== null
      ? Number((projectedCgpa - currentCgpa).toFixed(2))
      : null;

  return {
    projectedCgpa,
    projectedCredits,
    projectedWeightedPoints,
    delta,
    hasAnySelection,
    details,
  };
}

export interface ThisTermCgpaProjection {
  resultingCgpa: number | null;
  rawResultingCgpa: number | null;
  resultingCredits: number;
  resultingWeightedPoints: number;
  delta: number | null;
}

/**
 * Computes resulting CGPA after the active term assuming a uniform grade point `termGpa`
 * for every active course, honoring the retake rule (higher of old grade points and `termGpa`,
 * without adding the course's credits again).
 */
export function computeAfterThisTermCgpa(params: {
  countedByGroupKey: Record<string, CountedCourseAttempt>;
  currentCgpa: number | null;
  activeCourses: UserCourse[];
  termGpa: number;
  catalog: CourseCatalogItem[];
}): ThisTermCgpaProjection {
  const { countedByGroupKey, currentCgpa, activeCourses, termGpa, catalog } = params;

  const projectedMap: Record<string, { credits: number; points: number }> = {};
  for (const [k, att] of Object.entries(countedByGroupKey)) {
    projectedMap[k] = { credits: att.credits, points: att.points };
  }

  for (const course of activeCourses) {
    if (course.status === 'dropped') continue;
    const credits = resolveCourseCredits(course, catalog);
    const groupKey = getCourseGroupKey(course, catalog);
    const prior = countedByGroupKey[groupKey];

    if (prior) {
      projectedMap[groupKey] = {
        credits: prior.credits,
        points: Math.max(prior.points, termGpa),
      };
    } else {
      projectedMap[groupKey] = {
        credits,
        points: termGpa,
      };
    }
  }

  let resultingCredits = 0;
  let resultingWeightedPoints = 0;
  for (const item of Object.values(projectedMap)) {
    resultingCredits += item.credits;
    resultingWeightedPoints += item.credits * item.points;
  }

  const rawResultingCgpa =
    resultingCredits > 0 ? resultingWeightedPoints / resultingCredits : null;
  const resultingCgpa =
    rawResultingCgpa !== null ? Number(rawResultingCgpa.toFixed(2)) : null;
  const delta =
    resultingCgpa !== null && currentCgpa !== null
      ? Number((resultingCgpa - currentCgpa).toFixed(2))
      : null;

  return {
    resultingCgpa,
    rawResultingCgpa,
    resultingCredits,
    resultingWeightedPoints,
    delta,
  };
}

export function describeNearestLetterGrades(
  termGpa: number,
  gradingConfig?: GradingConfig | null
): string {
  const grading = gradingConfig || DEFAULT_GRADING_CONFIG;
  const countingGrades = (Object.entries(grading.grades) as [FinalGrade, { points: number; counts: boolean }][])
    .filter(([, cfg]) => Boolean(cfg?.counts))
    .map(([grade, cfg]) => ({ grade, points: Number(cfg.points) || 0 }))
    .sort((a, b) => a.points - b.points);

  if (countingGrades.length === 0) return '';

  const exact = countingGrades.find((item) => Math.abs(termGpa - item.points) < 0.005);
  if (exact) {
    return `at grade ${exact.grade} (${exact.points})`;
  }

  if (termGpa < countingGrades[0].points) {
    return `below ${countingGrades[0].grade} (${countingGrades[0].points})`;
  }

  const last = countingGrades[countingGrades.length - 1];
  if (termGpa > last.points) {
    return `above ${last.grade} (${last.points})`;
  }

  for (let i = 0; i < countingGrades.length - 1; i++) {
    const lower = countingGrades[i];
    const upper = countingGrades[i + 1];
    if (termGpa > lower.points && termGpa < upper.points) {
      return `between ${lower.grade} and ${upper.grade}`;
    }
  }

  return '';
}

export interface RequiredTermGpaResult {
  status: 'ok' | 'secured' | 'unreachable' | 'no_courses';
  requiredTermGpa: number | null;
  nearestGradesLabel: string;
  bestPossibleCgpa: number | null;
  worstCountedCgpa: number | null;
  activeTermCredits: number;
  retakeCount: number;
}

/**
 * Scans term GPA g from 0.00 to 10.00 in steps of 0.01 to find the smallest g
 * that achieves `targetCgpa` after the active term.
 */
export function computeRequiredTermGpa(params: {
  countedByGroupKey: Record<string, CountedCourseAttempt>;
  currentCgpa: number | null;
  activeCourses: UserCourse[];
  targetCgpa: number;
  catalog: CourseCatalogItem[];
  gradingConfig?: GradingConfig | null;
}): RequiredTermGpaResult {
  const { countedByGroupKey, currentCgpa, activeCourses, targetCgpa, catalog } = params;
  const grading = params.gradingConfig || DEFAULT_GRADING_CONFIG;

  const enrolled = activeCourses.filter((c) => c.status !== 'dropped');
  const activeTermCredits = enrolled.reduce(
    (sum, c) => sum + resolveCourseCredits(c, catalog),
    0
  );
  const retakeCount = enrolled.filter((c) => {
    const gk = getCourseGroupKey(c, catalog);
    return Boolean(countedByGroupKey[gk]);
  }).length;

  const sPoints = Number(grading.grades.S?.points ?? 10);
  const ePoints = Number(grading.grades.E?.points ?? 4);

  const bestPossibleCgpa = computeAfterThisTermCgpa({
    countedByGroupKey,
    currentCgpa,
    activeCourses: enrolled,
    termGpa: sPoints,
    catalog,
  }).resultingCgpa;

  const worstCountedCgpa = computeAfterThisTermCgpa({
    countedByGroupKey,
    currentCgpa,
    activeCourses: enrolled,
    termGpa: ePoints,
    catalog,
  }).resultingCgpa;

  if (enrolled.length === 0) {
    return {
      status: 'no_courses',
      requiredTermGpa: null,
      nearestGradesLabel: '',
      bestPossibleCgpa,
      worstCountedCgpa,
      activeTermCredits,
      retakeCount,
    };
  }

  for (let step = 0; step <= 1000; step++) {
    const g = step / 100;
    const proj = computeAfterThisTermCgpa({
      countedByGroupKey,
      currentCgpa,
      activeCourses: enrolled,
      termGpa: g,
      catalog,
    });

    if (proj.rawResultingCgpa !== null && proj.rawResultingCgpa >= targetCgpa - 1e-9) {
      if (step === 0) {
        return {
          status: 'secured',
          requiredTermGpa: 0,
          nearestGradesLabel: '',
          bestPossibleCgpa,
          worstCountedCgpa,
          activeTermCredits,
          retakeCount,
        };
      }
      return {
        status: 'ok',
        requiredTermGpa: g,
        nearestGradesLabel: describeNearestLetterGrades(g, grading),
        bestPossibleCgpa,
        worstCountedCgpa,
        activeTermCredits,
        retakeCount,
      };
    }
  }

  return {
    status: 'unreachable',
    requiredTermGpa: null,
    nearestGradesLabel: '',
    bestPossibleCgpa,
    worstCountedCgpa,
    activeTermCredits,
    retakeCount,
  };
}

