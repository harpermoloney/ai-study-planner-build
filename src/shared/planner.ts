export interface StudyTaskInput {
  id: string;
  name: string;
  courseName: string;
  deadlineDate: string; // YYYY-MM-DD
  deadlineTime: string; // HH:MM or ""
  estimatedHours: number;
  gradeWeight: number | null;
  orderIndex: number;
  excluded?: boolean;
}

export interface DailyAvailabilityInput {
  dayIndex: number;
  date: string; // YYYY-MM-DD
  availableHours: number;
}

export interface DeadlineCutoffInput {
  key: string; // `${date}|${time}`
  date: string;
  time: string; // HH:MM
  cumulativeAvailableHours: number;
  taskIds: string[];
  taskNames: string[];
}

export interface StudyPlanRequest {
  startDate: string; // YYYY-MM-DD
  tasks: StudyTaskInput[];
  dailyAvailability: DailyAvailabilityInput[];
  deadlineCutoffs: DeadlineCutoffInput[];
}

export interface UrgentAffectedTask {
  taskId: string;
  taskName: string;
  deadlineDisplay: string;
  unscheduledBeforeDeadlineHours: number;
  adjustmentSuggestion: string;
}

export interface PrioritizedTaskItem {
  taskId: string;
  rank: number;
  taskName: string;
  courseName: string;
  deadlineDisplay: string;
  gradeWeightPct: number | null;
  estimatedHours: number;
  rationale: string;
}

export interface ScheduleAllocationItem {
  taskId: string;
  taskName: string;
  courseName: string;
  allocatedHours: number;
  notes: string;
}

export interface ScheduleDayItem {
  dayIndex: number;
  date: string;
  dayLabel: string;
  availableHours: number;
  totalScheduledHours: number;
  allocations: ScheduleAllocationItem[];
}

export interface RemainingTaskItem {
  taskId: string;
  taskName: string;
  estimatedHours: number;
  scheduledHours: number;
  remainingHours: number;
  dueWithinWindow: boolean;
  statusNote: string;
}

export interface CumulativeDeadlineCheckItem {
  deadlineLabel: string;
  cumulativeAvailableHours: number;
  cumulativeWorkloadDueHours: number;
  netFlexibilityHours: number;
  note: string;
}

export interface GeneratedStudyPlan {
  urgentDeadlineWarning: {
    hasWarning: boolean;
    summary: string;
    affectedTasks: UrgentAffectedTask[];
  };
  assumptionsNote: string;
  prioritizedTasks: PrioritizedTaskItem[];
  schedule: ScheduleDayItem[];
  remainingWorkload: {
    totalEstimatedHours: number;
    totalScheduledHours: number;
    totalUnscheduledHours: number;
    tasks: RemainingTaskItem[];
  };
  deadlineFlexibilityAndWarnings: {
    summary: string;
    cumulativeChecks: CumulativeDeadlineCheckItem[];
    generalWeeklyShortage: string | null;
    flexibilityExplanation: string;
  };
  suggestedNextSteps: string[];
  closingNote: string;
}

export interface VerificationCheckItem {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface PlanVerificationResult {
  isValid: boolean;
  checks: VerificationCheckItem[];
}

const EPSILON = 0.02;

export function roundHours(value: number): number {
  return Math.round(value * 100) / 100;
}

export function addDaysToDateString(dateStr: string, days: number): string {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return dateStr;
  }
  const utc = Date.UTC(parts[0], parts[1] - 1, parts[2] + days);
  const d = new Date(utc);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function getPlanningDates(startDate: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDaysToDateString(startDate, i));
}

export function formatShortDate(dateStr: string): string {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return dateStr;
  }
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(d);
}

export function formatFullDate(dateStr: string): string {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return dateStr;
  }
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(d);
}

export function formatTimeDisplay(timeStr: string): string {
  if (!timeStr) return 'End of day (11:59 PM)';
  const [hStr, mStr] = timeStr.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return timeStr;
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${period}`;
}

export function isDeadlinePassed(startDate: string, deadlineDate: string): boolean {
  if (!startDate || !deadlineDate) return false;
  return deadlineDate < startDate;
}

export function isDateInPlanningWindow(startDate: string, dateStr: string): boolean {
  const dates = getPlanningDates(startDate);
  return dates.includes(dateStr);
}

export interface CutoffDescriptor {
  key: string;
  date: string;
  time: string;
  dayIndex: number;
  taskIds: string[];
  taskNames: string[];
  isMultipleOnSameDay: boolean;
}

export function getDeadlineCutoffsNeeded(
  startDate: string,
  tasks: StudyTaskInput[],
): CutoffDescriptor[] {
  const dates = getPlanningDates(startDate);
  const dateIndexMap = new Map<string, number>();
  dates.forEach((d, idx) => dateIndexMap.set(d, idx));

  const map = new Map<string, { date: string; time: string; dayIndex: number; taskIds: string[]; taskNames: string[] }>();

  for (const task of tasks) {
    if (task.excluded) continue;
    if (!task.deadlineTime) continue;
    const dayIndex = dateIndexMap.get(task.deadlineDate);
    if (dayIndex === undefined) continue;
    const key = `${task.deadlineDate}|${task.deadlineTime}`;
    const existing = map.get(key);
    if (existing) {
      existing.taskIds.push(task.id);
      existing.taskNames.push(task.name.trim() || 'Untitled task');
    } else {
      map.set(key, {
        date: task.deadlineDate,
        time: task.deadlineTime,
        dayIndex,
        taskIds: [task.id],
        taskNames: [task.name.trim() || 'Untitled task'],
      });
    }
  }

  const list = Array.from(map.entries())
    .map(([key, val]) => ({ key, ...val }))
    .sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return a.time.localeCompare(b.time);
    });

  const countByDate = new Map<string, number>();
  for (const item of list) {
    countByDate.set(item.date, (countByDate.get(item.date) ?? 0) + 1);
  }

  return list.map((item) => ({
    ...item,
    isMultipleOnSameDay: (countByDate.get(item.date) ?? 0) > 1,
  }));
}

export function sortTasksByPriority(tasks: StudyTaskInput[]): StudyTaskInput[] {
  const active = tasks.filter((t) => !t.excluded);
  const groups = new Map<string, StudyTaskInput[]>();

  for (const t of active) {
    const effectiveTime = t.deadlineTime ? t.deadlineTime : '23:59:59';
    const key = `${t.deadlineDate}|${effectiveTime}`;
    const list = groups.get(key) ?? [];
    list.push(t);
    groups.set(key, list);
  }

  const sortedKeys = Array.from(groups.keys()).sort((a, b) => a.localeCompare(b));
  const result: StudyTaskInput[] = [];

  for (const key of sortedKeys) {
    const group = groups.get(key) ?? [];
    if (group.length <= 1) {
      result.push(...group);
      continue;
    }
    const allWeightsKnown = group.every(
      (t) => t.gradeWeight !== null && t.gradeWeight !== undefined && !Number.isNaN(t.gradeWeight),
    );
    const sortedGroup = [...group].sort((a, b) => {
      if (allWeightsKnown) {
        const diff = (b.gradeWeight ?? 0) - (a.gradeWeight ?? 0);
        if (Math.abs(diff) > 1e-6) return diff;
      }
      return a.orderIndex - b.orderIndex;
    });
    result.push(...sortedGroup);
  }

  return result;
}

export interface PrecomputedDeadlineAnalysis {
  deadlineKey: string;
  deadlineLabel: string;
  deadlineDate: string;
  deadlineTime: string;
  dueWithinWindow: boolean;
  cumulativeAvailableHours: number;
  cumulativeWorkloadDueHours: number;
  netFlexibilityHours: number;
}

export function computeDeadlineAnalysis(request: StudyPlanRequest): PrecomputedDeadlineAnalysis[] {
  const dates = getPlanningDates(request.startDate);
  const lastWindowDate = dates[6];
  const prioritized = sortTasksByPriority(request.tasks);
  const cutoffMap = new Map<string, number>();
  for (const c of request.deadlineCutoffs) {
    cutoffMap.set(c.key, c.cumulativeAvailableHours);
  }

  const availByDate = new Map<string, number>();
  for (const d of request.dailyAvailability) {
    availByDate.set(d.date, d.availableHours);
  }

  const uniqueDeadlines = new Map<string, { date: string; time: string }>();
  for (const t of prioritized) {
    const effectiveTime = t.deadlineTime ? t.deadlineTime : '23:59:59';
    const key = `${t.deadlineDate}|${effectiveTime}`;
    if (!uniqueDeadlines.has(key)) {
      uniqueDeadlines.set(key, { date: t.deadlineDate, time: t.deadlineTime });
    }
  }

  const sortedKeys = Array.from(uniqueDeadlines.keys()).sort((a, b) => a.localeCompare(b));

  return sortedKeys.map((key) => {
    const info = uniqueDeadlines.get(key)!;
    const dueWithinWindow = info.date <= lastWindowDate;

    let cumAvail = 0;
    for (const d of dates) {
      if (d < info.date) {
        cumAvail += availByDate.get(d) ?? 0;
      } else if (d === info.date) {
        if (info.time) {
          cumAvail += cutoffMap.get(`${d}|${info.time}`) ?? 0;
        } else {
          cumAvail += availByDate.get(d) ?? 0;
        }
      }
    }

    let cumWorkload = 0;
    for (const t of prioritized) {
      const tTime = t.deadlineTime ? t.deadlineTime : '23:59:59';
      const tKey = `${t.deadlineDate}|${tTime}`;
      if (tKey <= key) {
        cumWorkload += t.estimatedHours;
      }
    }

    const label = `${formatShortDate(info.date)}${info.time ? ` at ${formatTimeDisplay(info.time)}` : ' (End of day)'}`;
    return {
      deadlineKey: key,
      deadlineLabel: label,
      deadlineDate: info.date,
      deadlineTime: info.time,
      dueWithinWindow,
      cumulativeAvailableHours: roundHours(cumAvail),
      cumulativeWorkloadDueHours: roundHours(cumWorkload),
      netFlexibilityHours: roundHours(cumAvail - cumWorkload),
    };
  });
}

export function verifyStudyPlan(
  request: StudyPlanRequest,
  plan: GeneratedStudyPlan,
): PlanVerificationResult {
  const checks: VerificationCheckItem[] = [];
  const planningDates = getPlanningDates(request.startDate);
  const lastWindowDate = planningDates[6];
  const activeTasks = request.tasks.filter((t) => !t.excluded);
  const taskMap = new Map<string, StudyTaskInput>();
  for (const t of activeTasks) {
    taskMap.set(t.id, t);
  }
  const availMap = new Map<string, number>();
  for (const d of request.dailyAvailability) {
    availMap.set(d.date, d.availableHours);
  }
  const cutoffMap = new Map<string, number>();
  for (const c of request.deadlineCutoffs) {
    cutoffMap.set(c.key, c.cumulativeAvailableHours);
  }

  // 1. Seven-day structure check
  const has7Days =
    Array.isArray(plan.schedule) &&
    plan.schedule.length === 7 &&
    plan.schedule.every((day, idx) => day.date === planningDates[idx]);
  checks.push({
    id: 'seven-days',
    label: 'Seven-day calendar alignment',
    passed: has7Days,
    detail: has7Days
      ? `Covers all 7 days starting ${formatShortDate(planningDates[0])}.`
      : 'Schedule does not match the 7 consecutive days from the selected start date.',
  });

  // 2. Daily totals & availability check
  let dailyTotalsValid = true;
  const dailyErrors: string[] = [];
  const scheduledByTask = new Map<string, number>();

  for (const day of plan.schedule ?? []) {
    const expectedAvail = availMap.get(day.date);
    if (expectedAvail === undefined) {
      dailyTotalsValid = false;
      dailyErrors.push(`Unexpected date ${day.date}.`);
      continue;
    }
    if (Math.abs(day.availableHours - expectedAvail) > EPSILON) {
      dailyTotalsValid = false;
      dailyErrors.push(`${day.date}: available hours (${day.availableHours}h) differ from input (${expectedAvail}h).`);
    }
    let sumAlloc = 0;
    for (const alloc of day.allocations ?? []) {
      if (alloc.allocatedHours < -EPSILON) {
        dailyTotalsValid = false;
        dailyErrors.push(`${day.date}: negative hours (${alloc.allocatedHours}h) on ${alloc.taskName}.`);
      }
      sumAlloc += alloc.allocatedHours;
      scheduledByTask.set(alloc.taskId, (scheduledByTask.get(alloc.taskId) ?? 0) + alloc.allocatedHours);
    }
    if (Math.abs(sumAlloc - day.totalScheduledHours) > EPSILON) {
      dailyTotalsValid = false;
      dailyErrors.push(
        `${day.date}: allocation sum (${roundHours(sumAlloc)}h) does not equal stated daily total (${day.totalScheduledHours}h).`,
      );
    }
    if (sumAlloc > expectedAvail + EPSILON) {
      dailyTotalsValid = false;
      dailyErrors.push(
        `${day.date}: scheduled (${roundHours(sumAlloc)}h) exceeds daily availability (${expectedAvail}h).`,
      );
    }
  }
  checks.push({
    id: 'daily-availability',
    label: 'Daily totals & availability limits',
    passed: dailyTotalsValid,
    detail: dailyTotalsValid
      ? 'Every day matches entered availability and sums accurately.'
      : dailyErrors.join(' '),
  });

  // 3. Task allocation bounds check
  let taskCapValid = true;
  const capErrors: string[] = [];
  for (const [taskId, schedHours] of scheduledByTask.entries()) {
    const task = taskMap.get(taskId);
    if (!task) {
      taskCapValid = false;
      capErrors.push(`Unknown or excluded task ID "${taskId}" received ${roundHours(schedHours)}h.`);
      continue;
    }
    if (schedHours > task.estimatedHours + EPSILON) {
      taskCapValid = false;
      capErrors.push(
        `"${task.name}" scheduled for ${roundHours(schedHours)}h exceeds estimated ${task.estimatedHours}h.`,
      );
    }
  }
  checks.push({
    id: 'task-caps',
    label: 'Task hour allocation caps',
    passed: taskCapValid,
    detail: taskCapValid
      ? 'No task is allocated more than its estimated remaining hours.'
      : capErrors.join(' '),
  });

  // 4. Deadline compliance check (date and specific time cutoffs)
  let deadlineCompliant = true;
  const deadlineErrors: string[] = [];

  for (const day of plan.schedule ?? []) {
    for (const alloc of day.allocations ?? []) {
      if (alloc.allocatedHours <= EPSILON) continue;
      const task = taskMap.get(alloc.taskId);
      if (!task) continue;
      if (day.date > task.deadlineDate) {
        deadlineCompliant = false;
        deadlineErrors.push(
          `"${task.name}" has ${alloc.allocatedHours}h scheduled on ${day.date} after its deadline ${task.deadlineDate}.`,
        );
      }
    }

    // Check specific deadline time cutoffs on this day
    const dayCutoffs = request.deadlineCutoffs
      .filter((c) => c.date === day.date)
      .sort((a, b) => a.time.localeCompare(b.time));

    for (const cutoff of dayCutoffs) {
      let hoursAllocatedForTasksAtOrBeforeCutoff = 0;
      for (const alloc of day.allocations ?? []) {
        const task = taskMap.get(alloc.taskId);
        if (!task) continue;
        if (task.deadlineDate === day.date && task.deadlineTime && task.deadlineTime <= cutoff.time) {
          hoursAllocatedForTasksAtOrBeforeCutoff += alloc.allocatedHours;
        }
      }
      if (hoursAllocatedForTasksAtOrBeforeCutoff > cutoff.cumulativeAvailableHours + EPSILON) {
        deadlineCompliant = false;
        deadlineErrors.push(
          `${day.date} before ${formatTimeDisplay(cutoff.time)}: ${roundHours(hoursAllocatedForTasksAtOrBeforeCutoff)}h scheduled for tasks due by that time exceeds ${cutoff.cumulativeAvailableHours}h available before deadline.`,
        );
      }
    }
  }
  checks.push({
    id: 'deadline-compliance',
    label: 'Deadline date & cutoff compliance',
    passed: deadlineCompliant,
    detail: deadlineCompliant
      ? 'All scheduled hours occur on or before each task deadline and time cutoff.'
      : deadlineErrors.join(' '),
  });

  // 5. Remaining workload arithmetic check
  const expectedTotalEst = roundHours(activeTasks.reduce((acc, t) => acc + t.estimatedHours, 0));
  const actualTotalSched = roundHours(
    Array.from(scheduledByTask.values()).reduce((acc, v) => acc + v, 0),
  );
  const expectedTotalUnsched = roundHours(expectedTotalEst - actualTotalSched);

  let remainingValid = true;
  const remainingErrors: string[] = [];
  if (Math.abs((plan.remainingWorkload?.totalEstimatedHours ?? -1) - expectedTotalEst) > EPSILON) {
    remainingValid = false;
    remainingErrors.push(
      `Total estimated (${plan.remainingWorkload?.totalEstimatedHours}h) differs from ${expectedTotalEst}h.`,
    );
  }
  if (Math.abs((plan.remainingWorkload?.totalScheduledHours ?? -1) - actualTotalSched) > EPSILON) {
    remainingValid = false;
    remainingErrors.push(
      `Total scheduled (${plan.remainingWorkload?.totalScheduledHours}h) differs from ${actualTotalSched}h.`,
    );
  }
  if (Math.abs((plan.remainingWorkload?.totalUnscheduledHours ?? -1) - expectedTotalUnsched) > EPSILON) {
    remainingValid = false;
    remainingErrors.push(
      `Total unscheduled (${plan.remainingWorkload?.totalUnscheduledHours}h) differs from ${expectedTotalUnsched}h.`,
    );
  }
  for (const t of activeTasks) {
    const reported = plan.remainingWorkload?.tasks?.find((rt) => rt.taskId === t.id);
    const actualTaskSched = roundHours(scheduledByTask.get(t.id) ?? 0);
    const expectedTaskRem = roundHours(t.estimatedHours - actualTaskSched);
    if (!reported) {
      remainingValid = false;
      remainingErrors.push(`Missing remaining workload entry for "${t.name}".`);
      continue;
    }
    if (
      Math.abs(reported.scheduledHours - actualTaskSched) > EPSILON ||
      Math.abs(reported.remainingHours - expectedTaskRem) > EPSILON
    ) {
      remainingValid = false;
      remainingErrors.push(
        `"${t.name}" remaining math mismatch (scheduled ${reported.scheduledHours}h vs ${actualTaskSched}h, remaining ${reported.remainingHours}h vs ${expectedTaskRem}h).`,
      );
    }
  }
  checks.push({
    id: 'remaining-workload',
    label: 'Remaining workload reconciliation',
    passed: remainingValid,
    detail: remainingValid
      ? `Total ${expectedTotalEst}h = ${actualTotalSched}h scheduled + ${expectedTotalUnsched}h remaining.`
      : remainingErrors.join(' '),
  });

  // 6. Prioritization rule check
  const expectedOrder = sortTasksByPriority(activeTasks);
  const actualIds = (plan.prioritizedTasks ?? []).map((p) => p.taskId);
  const priorityMatches =
    actualIds.length === expectedOrder.length &&
    expectedOrder.every((t, idx) => actualIds[idx] === t.id);
  checks.push({
    id: 'prioritization-order',
    label: 'Deadline & grade-weight prioritization',
    passed: priorityMatches,
    detail: priorityMatches
      ? 'Task priority order follows earliest deadline, grade weight tie-breaker, and entry order.'
      : 'Task priority list order deviates from the required deadline / grade-weight prioritization rules.',
  });

  // 7. Urgent deadline warning consistency check
  const missedInWindowTasks = activeTasks.filter((t) => {
    if (t.deadlineDate > lastWindowDate) return false;
    const sched = scheduledByTask.get(t.id) ?? 0;
    return sched < t.estimatedHours - EPSILON;
  });
  const shouldWarn = missedInWindowTasks.length > 0;
  const warningMatches = Boolean(plan.urgentDeadlineWarning?.hasWarning) === shouldWarn;
  checks.push({
    id: 'urgent-warning-consistency',
    label: 'Urgent deadline conflict detection',
    passed: warningMatches,
    detail: warningMatches
      ? shouldWarn
        ? `Urgent warning accurately flags ${missedInWindowTasks.length} task(s) short of completion before deadline.`
        : 'No in-window deadline conflicts detected; urgent warning omitted.'
      : shouldWarn
        ? `Task(s) ${missedInWindowTasks.map((t) => `"${t.name}"`).join(', ')} cannot finish before their deadline, so an Urgent Deadline Warning is required.`
        : 'An Urgent Deadline Warning was shown even though all in-window tasks are fully scheduled before their deadlines.',
  });

  return {
    isValid: checks.every((c) => c.passed),
    checks,
  };
}
