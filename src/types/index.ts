export type UserLevel =
  | 'Foundation'
  | 'Diploma in Programming'
  | 'Diploma in Data Science'
  | 'Degree';

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  photoURL?: string;
  friendCode: string;
  friends: string[];
  activeTermId?: string;
  level: UserLevel;
  isAdmin: boolean;
  targetCgpa?: number;
  termTargetCgpa?: number;
  totalCredits?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface CgpaPlannerDoc {
  finalTargetCgpa?: number;
  termTargetCgpa?: number | null;
  termId?: string | null;
  updatedAt?: string;
}

export type AssessmentType = 'exam' | 'project';

export interface ExamComponents {
  quiz1: boolean;
  quiz2: boolean;
  endTerm: boolean;
  oppeCount: 0 | 1 | 2;
}

export interface ProjectComponents {
  hasProjectSubmission: boolean;
  hasViva: boolean;
}

export interface CourseCatalogItem {
  id: string;
  name: string;
  level: UserLevel;
  assessmentType: AssessmentType;
  credits?: number;
  examComponents?: ExamComponents;
  projectComponents?: ProjectComponents;
  createdAt?: string;
  updatedAt?: string;
}

export type CycleType = 'Jan' | 'May' | 'Sep';

export interface CalendarTerm {
  termId: string;
  cycle?: string;
  cycleType: CycleType;
  startDate: string; // YYYY-MM-DD
  quiz1Date: string; // YYYY-MM-DD
  quiz2Date: string; // YYYY-MM-DD
  endTermDate: string; // YYYY-MM-DD
  oppe1Window: {
    start: string;
    end: string;
  };
  oppe2Window: {
    start: string;
    end: string;
  };
  lastScrapedAt?: string;
  syncStatus: 'ok' | 'failed';
  source?: string;
  rawResponse?: string;
}

export interface WeeklyChecklist {
  assignmentSubmitted: boolean;
  practiceQuestionsCompleted: boolean;
  notesCreated: boolean;
}

export interface ComponentScore {
  score: number;
  max: number;
}

export interface CourseScores {
  quiz1?: ComponentScore;
  quiz2?: ComponentScore;
  endTerm?: ComponentScore;
  oppe1?: ComponentScore;
  oppe2?: ComponentScore;
  project?: ComponentScore;
  viva?: ComponentScore;
}

export type FinalGrade = 'S' | 'A' | 'B' | 'C' | 'D' | 'E' | 'I';

export interface GradeConfigItem {
  points: number;
  counts: boolean;
}

export interface GradingConfig {
  grades: Record<FinalGrade, GradeConfigItem>;
  updatedAt?: string;
}

export type CourseStatus = 'enrolled' | 'dropped';

export interface UserCourse {
  id: string;
  courseId: string;
  name: string;
  level: UserLevel;
  assessmentType: AssessmentType;
  credits?: number;
  examComponents?: ExamComponents;
  projectComponents?: ProjectComponents;
  color: string;
  scores: CourseScores;
  weeklyProgress: Record<string, WeeklyChecklist>; // 'week1' .. 'week12'
  status?: CourseStatus; // 'enrolled' | 'dropped'
  droppedAt?: string; // ISO string
  finalGrade?: FinalGrade | null;
}

export interface UserTerm {
  termId: string;
  calendarId: string;
  termName: string;
  isActive: boolean;
  createdAt: string;
  isManualBackfill?: boolean;
}

export interface FriendRequest {
  id: string;
  fromUid: string;
  toUid: string;
  fromName: string;
  fromEmail: string;
  fromPhotoURL?: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: string;
}

export interface FriendSummary {
  uid: string;
  name: string;
  email: string;
  photoURL?: string;
  friendCode: string;
  level: UserLevel;
  activeTermId?: string;
  currentWeek?: number;
  completionRate?: number; // 0 to 100%
  completedItemsCount?: number;
  totalItemsCount?: number;
}

export interface TrafficLogEntry {
  id: string;
  timestamp: string; // ISO string
  event?: string;
  page?: string;
  path?: string;
  visitorId: string;
  userId?: string;
  userName?: string;
  userEmail?: string;
  userLevel?: string;
  isGuest: boolean;
  device: 'desktop' | 'mobile' | 'tablet';
  browser: string;
  os: string;
  referrer?: string;
}

export interface DailyTrafficMetric {
  date: string; // YYYY-MM-DD in Asia/Kolkata
  totalVisits: number;
  uniqueVisitors?: number;
  loggedInCount?: number;
  loggedInUids?: string[];
  guestVisits: number;
  studentVisits: number;
  pageViews?: Record<string, number>;
}

export interface TrafficSummary {
  totalVisits: number;
  uniqueVisitors?: number;
  registeredUsers?: number;
  todayVisits: number; // Logged-in today count
  activeSessions: number;
  pageViews?: Record<string, number>;
  deviceDistribution: {
    desktop: number;
    mobile: number;
    tablet: number;
  };
  browserDistribution?: Record<string, number>;
  levelDistribution?: Record<string, number>;
  dailyHistory: Record<string, DailyTrafficMetric>;
  lastUpdated: string;
}

export interface ResourceItem {
  id: string;
  heading: string;
  url: string;
  description?: string;
  order: number;
  createdAt?: string;
}

export interface UserTask {
  id: string;
  title: string;
  date: string; // "YYYY-MM-DD", India date, never a timestamp
  done: boolean;
  courseId?: string;
  courseName?: string;
  createdAt: string;
}

export interface StudyLogEntry {
  id: string;
  termId: string;
  date: string; // "YYYY-MM-DD", India date
  courseId?: string;
  courseName: string;
  courseColor?: string;
  summary: string;
  createdAt: string;
}

export interface StickyNote {
  id: string; // 'general' or courseId
  title: string;
  content: string;
  isGeneral: boolean;
  courseId?: string;
  termId?: string;
  color?: string;
  updatedAt: string;
}

export interface TimetableSlot {
  id: string;
  startTime: string; // "HH:MM" 24h format, e.g. "16:00"
  endTime: string;   // "HH:MM" 24h format, e.g. "18:00"
  title: string;     // Activity label, max 100 chars
  courseId?: string;
  courseName?: string;
  courseColor?: string;
  createdAt: string;
}

