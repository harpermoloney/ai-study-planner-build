import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CalendarDays,
  Loader2,
  RotateCcw,
  Send,
} from 'lucide-react';
import { AvailabilityPanel } from './components/AvailabilityPanel.tsx';
import { StudyPlanResults } from './components/StudyPlanResults.tsx';
import { TaskManager } from './components/TaskManager.tsx';
import {
  addDaysToDateString,
  formatShortDate,
  formatTimeDisplay,
  getDeadlineCutoffsNeeded,
  getPlanningDates,
  isDeadlinePassed,
  roundHours,
  verifyStudyPlan,
} from './shared/planner.ts';
import type {
  GeneratedStudyPlan,
  PlanVerificationResult,
  StudyPlanRequest,
  StudyTaskInput,
} from './shared/planner.ts';

const SESSION_KEY = 'ai_study_planner_session_v1';

function getTodayDateString(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `task-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

interface SessionSnapshot {
  startDate: string;
  tasks: StudyTaskInput[];
  dailyHoursStrings: string[];
  cutoffHoursMap: Record<string, string>;
  generatedPlan: GeneratedStudyPlan | null;
  lastGeneratedRequest: StudyPlanRequest | null;
}

const DEFAULT_DAILY_HOURS = ['3', '3', '3', '3', '3', '4', '4'];

function loadSession(): SessionSnapshot | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SessionSnapshot>;
    if (
      typeof parsed.startDate === 'string' &&
      Array.isArray(parsed.tasks) &&
      Array.isArray(parsed.dailyHoursStrings) &&
      parsed.dailyHoursStrings.length === 7
    ) {
      return {
        startDate: parsed.startDate,
        tasks: parsed.tasks,
        dailyHoursStrings: parsed.dailyHoursStrings,
        cutoffHoursMap: parsed.cutoffHoursMap ?? {},
        generatedPlan: parsed.generatedPlan ?? null,
        lastGeneratedRequest: parsed.lastGeneratedRequest ?? null,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export default function App() {
  const initialSession = useMemo(() => loadSession(), []);

  const [startDate, setStartDate] = useState<string>(
    () => initialSession?.startDate ?? getTodayDateString(),
  );
  const [tasks, setTasks] = useState<StudyTaskInput[]>(() => initialSession?.tasks ?? []);
  const [dailyHoursStrings, setDailyHoursStrings] = useState<string[]>(
    () => initialSession?.dailyHoursStrings ?? DEFAULT_DAILY_HOURS,
  );
  const [cutoffHoursMap, setCutoffHoursMap] = useState<Record<string, string>>(
    () => initialSession?.cutoffHoursMap ?? {},
  );

  const [generatedPlan, setGeneratedPlan] = useState<GeneratedStudyPlan | null>(
    () => initialSession?.generatedPlan ?? null,
  );
  const [lastGeneratedRequest, setLastGeneratedRequest] = useState<StudyPlanRequest | null>(
    () => initialSession?.lastGeneratedRequest ?? null,
  );

  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [apiError, setApiError] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [confirmingReset, setConfirmingReset] = useState(false);

  const resultsContainerRef = useRef<HTMLDivElement | null>(null);

  // Persist active session state in sessionStorage only
  useEffect(() => {
    try {
      const snapshot: SessionSnapshot = {
        startDate,
        tasks,
        dailyHoursStrings,
        cutoffHoursMap,
        generatedPlan,
        lastGeneratedRequest,
      };
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(snapshot));
    } catch {
      // Ignore storage quota issues in restricted browsers
    }
  }, [
    startDate,
    tasks,
    dailyHoursStrings,
    cutoffHoursMap,
    generatedPlan,
    lastGeneratedRequest,
  ]);

  const planningDates = useMemo(() => getPlanningDates(startDate), [startDate]);
  const neededCutoffs = useMemo(
    () => getDeadlineCutoffsNeeded(startDate, tasks),
    [startDate, tasks],
  );

  const activeTasks = useMemo(() => tasks.filter((t) => !t.excluded), [tasks]);
  const totalEstimatedHours = useMemo(
    () => roundHours(activeTasks.reduce((sum, t) => sum + t.estimatedHours, 0)),
    [activeTasks],
  );
  const totalWeeklyAvailable = useMemo(
    () =>
      roundHours(
        dailyHoursStrings.reduce((sum, raw) => {
          const n = Number(raw);
          return sum + (raw.trim() !== '' && !Number.isNaN(n) && n >= 0 && n <= 24 ? n : 0);
        }, 0),
      ),
    [dailyHoursStrings],
  );

  // Build normalized request snapshot to detect stale plans and send to API
  const buildCurrentRequest = (): {
    request: StudyPlanRequest | null;
    errors: string[];
  } => {
    const errors: string[] = [];

    if (!startDate || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
      errors.push('Select a valid planning start date.');
    }

    if (activeTasks.length === 0) {
      errors.push('Add at least one active academic task.');
    }

    for (const t of activeTasks) {
      if (!t.name.trim()) {
        errors.push('Every active task must have a task name.');
      }
      if (isDeadlinePassed(startDate, t.deadlineDate)) {
        errors.push(
          `Task "${t.name}" has a deadline (${formatShortDate(t.deadlineDate)}) that has already passed. Exclude it or update its deadline.`,
        );
      }
      if (Number.isNaN(t.estimatedHours) || t.estimatedHours <= 0 || t.estimatedHours > 500) {
        errors.push(`Task "${t.name}" must have estimated remaining hours greater than 0.`);
      }
      if (
        t.gradeWeight !== null &&
        (Number.isNaN(t.gradeWeight) || t.gradeWeight < 0 || t.gradeWeight > 100)
      ) {
        errors.push(`Task "${t.name}" grade weight must be between 0% and 100%.`);
      }
    }

    const dailyAvailability = planningDates.map((date, idx) => {
      const raw = (dailyHoursStrings[idx] ?? '').trim();
      const num = Number(raw);
      if (raw === '' || Number.isNaN(num) || num < 0 || num > 24) {
        errors.push(
          `Available study hours for ${formatShortDate(date)} must be entered between 0 and 24.`,
        );
      }
      return {
        dayIndex: idx,
        date,
        availableHours: raw === '' || Number.isNaN(num) ? 0 : roundHours(num),
      };
    });

    const availMap = new Map(dailyAvailability.map((d) => [d.date, d.availableHours]));
    const lastCutoffByDate = new Map<string, number>();

    const deadlineCutoffs = neededCutoffs.map((c) => {
      const raw = (cutoffHoursMap[c.key] ?? '').trim();
      const num = Number(raw);
      const dayAvail = availMap.get(c.date) ?? 0;

      if (raw === '' || Number.isNaN(num) || num < 0) {
        errors.push(
          `Enter how many hours are available on ${formatShortDate(c.date)} before ${formatTimeDisplay(c.time)}.`,
        );
      } else if (num > dayAvail) {
        errors.push(
          `Hours before ${formatTimeDisplay(c.time)} on ${formatShortDate(c.date)} (${num}h) cannot exceed that day's availability (${dayAvail}h).`,
        );
      } else {
        const prev = lastCutoffByDate.get(c.date);
        if (prev !== undefined && num < prev) {
          errors.push(
            `Cumulative hours before ${formatTimeDisplay(c.time)} on ${formatShortDate(c.date)} (${num}h) cannot be less than an earlier deadline cutoff on the same day (${prev}h).`,
          );
        }
        lastCutoffByDate.set(c.date, num);
      }

      return {
        key: c.key,
        date: c.date,
        time: c.time,
        cumulativeAvailableHours: raw === '' || Number.isNaN(num) ? 0 : roundHours(num),
        taskIds: c.taskIds,
        taskNames: c.taskNames,
      };
    });

    if (errors.length > 0) {
      return { request: null, errors };
    }

    return {
      request: {
        startDate,
        tasks,
        dailyAvailability,
        deadlineCutoffs,
      },
      errors: [],
    };
  };

  const isStale = useMemo(() => {
    if (!generatedPlan || !lastGeneratedRequest) return false;
    const currentSignature = JSON.stringify({
      startDate,
      tasks: activeTasks.map((t) => ({
        id: t.id,
        name: t.name,
        courseName: t.courseName,
        deadlineDate: t.deadlineDate,
        deadlineTime: t.deadlineTime,
        estimatedHours: t.estimatedHours,
        gradeWeight: t.gradeWeight,
        orderIndex: t.orderIndex,
      })),
      dailyHoursStrings,
      cutoffKeys: neededCutoffs.map((c) => ({
        key: c.key,
        val: cutoffHoursMap[c.key] ?? '',
      })),
    });

    const lastSignature = JSON.stringify({
      startDate: lastGeneratedRequest.startDate,
      tasks: lastGeneratedRequest.tasks
        .filter((t) => !t.excluded)
        .map((t) => ({
          id: t.id,
          name: t.name,
          courseName: t.courseName,
          deadlineDate: t.deadlineDate,
          deadlineTime: t.deadlineTime,
          estimatedHours: t.estimatedHours,
          gradeWeight: t.gradeWeight,
          orderIndex: t.orderIndex,
        })),
      dailyHoursStrings: lastGeneratedRequest.dailyAvailability.map((d) =>
        String(d.availableHours),
      ),
      cutoffKeys: lastGeneratedRequest.deadlineCutoffs.map((c) => ({
        key: c.key,
        val: String(c.cumulativeAvailableHours),
      })),
    });

    return currentSignature !== lastSignature;
  }, [
    generatedPlan,
    lastGeneratedRequest,
    startDate,
    activeTasks,
    dailyHoursStrings,
    neededCutoffs,
    cutoffHoursMap,
  ]);

  const liveVerification: PlanVerificationResult | null = useMemo(() => {
    if (!generatedPlan || !lastGeneratedRequest) return null;
    return verifyStudyPlan(lastGeneratedRequest, generatedPlan);
  }, [generatedPlan, lastGeneratedRequest]);

  const handleAddTask = (taskData: Omit<StudyTaskInput, 'id' | 'orderIndex'>) => {
    setTasks((prev) => {
      const maxOrder = prev.reduce((max, t) => Math.max(max, t.orderIndex), -1);
      return [
        ...prev,
        {
          ...taskData,
          id: createId(),
          orderIndex: maxOrder + 1,
        },
      ];
    });
    setValidationErrors([]);
  };

  const handleUpdateTask = (id: string, updates: Partial<StudyTaskInput>) => {
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, ...updates } : t)));
    setValidationErrors([]);
  };

  const handleRemoveTask = (id: string) => {
    setTasks((prev) => prev.filter((t) => t.id !== id));
    setValidationErrors([]);
  };

  const handleDailyHourChange = (dayIndex: number, value: string) => {
    setDailyHoursStrings((prev) => prev.map((v, i) => (i === dayIndex ? value : v)));
    setValidationErrors([]);
  };

  const handleCutoffHourChange = (key: string, value: string) => {
    setCutoffHoursMap((prev) => ({ ...prev, [key]: value }));
    setValidationErrors([]);
  };

  const handleLoadSample = () => {
    const sampleTasks: StudyTaskInput[] = [
      {
        id: createId(),
        name: 'Linear Algebra Problem Set 5',
        courseName: 'MATH 240',
        deadlineDate: addDaysToDateString(startDate, 2),
        deadlineTime: '14:00',
        estimatedHours: 4.5,
        gradeWeight: 10,
        orderIndex: 0,
      },
      {
        id: createId(),
        name: 'Cognitive Psychology Lab Report',
        courseName: 'PSYC 212',
        deadlineDate: addDaysToDateString(startDate, 2),
        deadlineTime: '23:59',
        estimatedHours: 3.5,
        gradeWeight: 18,
        orderIndex: 1,
      },
      {
        id: createId(),
        name: 'Algorithms Midterm Exam Review',
        courseName: 'CS 320',
        deadlineDate: addDaysToDateString(startDate, 4),
        deadlineTime: '',
        estimatedHours: 7,
        gradeWeight: 30,
        orderIndex: 2,
      },
      {
        id: createId(),
        name: 'Modern History Essay Outline',
        courseName: 'HIST 105',
        deadlineDate: addDaysToDateString(startDate, 8),
        deadlineTime: '',
        estimatedHours: 4,
        gradeWeight: 15,
        orderIndex: 3,
      },
    ];

    setTasks(sampleTasks);
    setDailyHoursStrings(['3', '3.5', '4', '3', '4', '4', '2']);
    setCutoffHoursMap({
      [`${addDaysToDateString(startDate, 2)}|14:00`]: '2',
      [`${addDaysToDateString(startDate, 2)}|23:59`]: '4',
    });
    setValidationErrors([]);
    setApiError(null);
  };

  const handleGeneratePlan = async () => {
    const { request, errors } = buildCurrentRequest();
    if (!request || errors.length > 0) {
      setValidationErrors(errors);
      return;
    }

    setValidationErrors([]);
    setApiError(null);
    setIsGenerating(true);

    setTimeout(() => {
      resultsContainerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);

    try {
      const response = await fetch('/api/generate-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || 'Unable to generate study plan.');
      }

      setGeneratedPlan(data.plan as GeneratedStudyPlan);
      setLastGeneratedRequest(request);
    } catch (err: unknown) {
      setApiError(
        err instanceof Error
          ? err.message
          : 'An unexpected error occurred while generating the schedule.',
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const executeReset = () => {
    setStartDate(getTodayDateString());
    setTasks([]);
    setDailyHoursStrings(DEFAULT_DAILY_HOURS);
    setCutoffHoursMap({});
    setGeneratedPlan(null);
    setLastGeneratedRequest(null);
    setValidationErrors([]);
    setApiError(null);
    setConfirmingReset(false);
    try {
      sessionStorage.removeItem(SESSION_KEY);
    } catch {
      // Ignore storage errors
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Top Navigation Bar — strict 3-zone contract */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-8">
          <a
            href="#planning-section"
            className="font-display text-lg font-bold tracking-tight text-navy-900 whitespace-nowrap shrink-0"
          >
            AI Study Planner
          </a>

          <nav
            aria-label="Page sections"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600"
          >
            <a
              href="#planning-section"
              className="hover:text-navy-800 transition-colors whitespace-nowrap shrink-0"
            >
              Planning Setup
            </a>
            <a
              href="#tasks-section"
              className="hover:text-navy-800 transition-colors whitespace-nowrap shrink-0"
            >
              Tasks
            </a>
            <a
              href="#availability-section"
              className="hover:text-navy-800 transition-colors whitespace-nowrap shrink-0"
            >
              Availability
            </a>
            <a
              href="#results-section"
              className="hover:text-navy-800 transition-colors whitespace-nowrap shrink-0"
            >
              Study Plan
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setConfirmingReset(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-navy-800 bg-navy-50 hover:bg-navy-100 border border-navy-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Reset Plan
            </button>
          </div>
        </div>

        {/* Inline Reset Confirmation Strip */}
        {confirmingReset && (
          <div
            role="alertdialog"
            aria-label="Confirm reset plan"
            className="bg-amber-50 border-t border-amber-200 px-4 sm:px-6 lg:px-8 py-2.5"
          >
            <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs">
              <span className="font-medium text-amber-950">
                Clear all tasks, availability hours, and generated results for this session?
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmingReset(false)}
                  className="px-3 py-1.5 font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                >
                  Keep Current Plan
                </button>
                <button
                  type="button"
                  onClick={executeReset}
                  className="px-3 py-1.5 font-semibold text-white bg-red-700 hover:bg-red-800 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                >
                  Confirm Reset
                </button>
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* 1. Planning Information */}
        <section
          id="planning-section"
          aria-labelledby="planning-heading"
          className="bg-white border border-slate-200 rounded-xl p-6 sm:p-7"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="max-w-2xl">
              <h1
                id="planning-heading"
                className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight text-balance"
              >
                Seven-Day Academic Workload Planner
              </h1>
              <p className="mt-2 text-sm sm:text-base text-slate-600 leading-relaxed">
                Organize your university assignments, exams, and readings into a realistic
                seven-day study schedule. Enter your deadlines, remaining hours, and daily
                availability to identify urgent bottlenecks and build a balanced plan.
              </p>
            </div>

            <div className="w-full lg:w-72 shrink-0 bg-slate-50 border border-slate-200 rounded-lg p-4">
              <label
                htmlFor="planning-start-date"
                className="flex items-center gap-2 text-sm font-semibold text-slate-800 mb-2"
              >
                <CalendarDays className="w-4 h-4 text-navy-800" aria-hidden="true" />
                Planning Start Date
              </label>
              <input
                id="planning-start-date"
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setValidationErrors([]);
                }}
                className="w-full px-3.5 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-navy-700 focus:border-navy-700 transition-colors"
              />
              <p className="mt-2 text-xs text-slate-500 font-mono tabular-nums">
                Window: {formatShortDate(planningDates[0])} – {formatShortDate(planningDates[6])}
              </p>
            </div>
          </div>

          {/* Summary Bar */}
          <div className="mt-6 pt-5 border-t border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <div className="text-xs text-slate-500">Planning Horizon</div>
              <div className="mt-0.5 text-base font-semibold font-mono tabular-nums text-slate-900">
                7 Days
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Active Tasks</div>
              <div className="mt-0.5 text-base font-semibold font-mono tabular-nums text-slate-900">
                {activeTasks.length}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Total Workload</div>
              <div className="mt-0.5 text-base font-semibold font-mono tabular-nums text-navy-800">
                {totalEstimatedHours}h
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Weekly Availability</div>
              <div className="mt-0.5 text-base font-semibold font-mono tabular-nums text-navy-800">
                {totalWeeklyAvailable}h
              </div>
            </div>
          </div>
        </section>

        {/* 2 & 3. Tasks and Availability Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7">
            <TaskManager
              startDate={startDate}
              tasks={tasks}
              onAddTask={handleAddTask}
              onUpdateTask={handleUpdateTask}
              onRemoveTask={handleRemoveTask}
              onLoadSample={handleLoadSample}
            />
          </div>

          <div className="lg:col-span-5 space-y-6">
            <AvailabilityPanel
              startDate={startDate}
              dailyHoursStrings={dailyHoursStrings}
              onDailyHourChange={handleDailyHourChange}
              tasks={tasks}
              cutoffHoursMap={cutoffHoursMap}
              onCutoffHourChange={handleCutoffHourChange}
            />

            {/* 4. Generate Study Plan Action Panel */}
            <section
              aria-labelledby="generate-heading"
              className="bg-white border border-slate-200 rounded-xl p-6"
            >
              <h2
                id="generate-heading"
                className="text-base font-semibold text-slate-900 tracking-tight"
              >
                Generate Study Plan
              </h2>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                Validates all deadlines, hour limits, and daily availability before generating and
                verifying your seven-day study schedule.
              </p>

              {validationErrors.length > 0 && (
                <div
                  role="alert"
                  className="mt-4 p-4 bg-red-50 border border-red-200 rounded-lg"
                >
                  <div className="flex items-center gap-2 text-xs font-semibold text-red-900">
                    <AlertCircle className="w-4 h-4 text-red-700 shrink-0" aria-hidden="true" />
                    <span>Please resolve the following before generating:</span>
                  </div>
                  <ul className="mt-2 space-y-1 list-disc list-inside text-xs text-red-800">
                    {validationErrors.map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                </div>
              )}

              <button
                type="button"
                onClick={handleGeneratePlan}
                disabled={isGenerating}
                className="mt-5 w-full inline-flex items-center justify-center gap-2.5 px-5 py-3 text-sm font-semibold text-white bg-navy-800 hover:bg-navy-900 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-navy-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap min-h-[44px]"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    Generating Study Plan...
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" aria-hidden="true" />
                    Generate Study Plan
                  </>
                )}
              </button>
            </section>
          </div>
        </div>

        {/* 5. Results Section */}
        <div id="results-section" ref={resultsContainerRef} className="scroll-mt-20">
          {isGenerating && (
            <section
              aria-label="Generating study plan"
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
            >
              <div className="flex items-center gap-3">
                <Loader2 className="w-5 h-5 text-navy-800 animate-spin" aria-hidden="true" />
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Building &amp; Verifying Your Seven-Day Schedule
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Prioritizing deadlines, checking time cutoffs, and reconciling daily hour totals.
                  </p>
                </div>
              </div>
              <div className="space-y-3 animate-pulse">
                <div className="h-10 bg-slate-100 rounded-lg w-full" />
                <div className="h-32 bg-slate-100 rounded-lg w-full" />
                <div className="h-44 bg-slate-100 rounded-lg w-full" />
              </div>
            </section>
          )}

          {!isGenerating && apiError && (
            <section
              role="alert"
              className="bg-red-50 border border-red-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <h2 className="text-base font-semibold text-red-950">
                    Unable to Generate Study Plan
                  </h2>
                  <p className="text-sm text-red-800 mt-1">{apiError}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleGeneratePlan}
                className="px-4 py-2 text-xs font-semibold text-white bg-navy-800 hover:bg-navy-900 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Try Again
              </button>
            </section>
          )}

          {!isGenerating && generatedPlan && liveVerification && (
            <StudyPlanResults
              plan={generatedPlan}
              verification={liveVerification}
              isStale={isStale}
              isGenerating={isGenerating}
              onRegenerate={handleGeneratePlan}
              onRequestReset={() => {
                setConfirmingReset(true);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          )}
        </div>
      </main>

      {/* Footer with Required Estimate Disclaimer */}
      <footer className="border-t border-slate-200 bg-white mt-12">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500">
          <p>
            Study plans depend on your estimated workloads and availability and do not guarantee
            academic results.
          </p>
          <p className="shrink-0">Session-only workspace · No account or external calendar required</p>
        </div>
      </footer>
    </div>
  );
}
