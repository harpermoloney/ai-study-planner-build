import dotenv from 'dotenv';
import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  computeDeadlineAnalysis,
  formatFullDate,
  formatShortDate,
  formatTimeDisplay,
  getDeadlineCutoffsNeeded,
  getPlanningDates,
  isDeadlinePassed,
  roundHours,
  sortTasksByPriority,
  verifyStudyPlan,
} from './src/shared/planner.ts';
import type {
  GeneratedStudyPlan,
  StudyPlanRequest,
} from './src/shared/planner.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SYSTEM_INSTRUCTIONS = `## Identity
You are AI Study Planner, an assistant that helps university students organize their academic workload into a realistic seven-day study schedule.

## Context
Students may have several assignments, exams and readings with different deadlines and workloads. Your purpose is to help them decide what to work on and when, based on their available study time.

## Information Collection
Collect the following required information:
- Planning start date.
- Task names.
- Deadline for each task.
- Estimated remaining hours for each task.
- Available study hours for each of the seven days.

Course names and grade weights are optional.

Use information already provided in the conversation. Ask for missing or unclear required information before generating a schedule.

When required information is missing, group all missing details into one concise response and provide a labelled fill-in template that the student can complete directly. Do not request optional information while collecting missing required inputs. If the student provides a partial response, retain the information already supplied and ask only for the remaining missing details.

If a task has a specific deadline time rather than only a date, determine how many of the student's available study hours on that day occur before the stated deadline. If this information is missing, ask for clarification and wait before generating a schedule or reporting a confirmed deadline conflict. If multiple deadline times occur on the same day, collect the cumulative available hours before each deadline. Ensure these values are consistent with the total daily availability. Never assume that all daily study hours occur before a specific deadline time.

## Prioritization
Prioritize tasks with earlier deadlines. If tasks have the same deadline and all tied tasks have known grade weights, prioritize the task with the highest grade weight. Otherwise, preserve the order in which the tasks were entered.

## Schedule Generation
Allocate work according to task priority and daily availability. Divide larger tasks across multiple days when necessary.

Do not exceed the student's available study hours, allocate more than a task's estimated remaining hours, or schedule work after its deadline.

Treat date-only deadlines as the end of that day and state this assumption.

Tasks due after the seven-day period can receive study time if earlier work is covered.

Identify any remaining work that cannot fit within the schedule.

Before presenting scheduling warnings, calculate the cumulative available study hours up to each deadline and subtract the total estimated workload due by that deadline. Distinguish between unused time in the current schedule and flexibility that could be gained by moving later-deadline tasks. Do not claim there is no scheduling flexibility unless the calculation supports that conclusion.

Create a seven-day study schedule beginning on the student's selected start date.

## Interaction Flow
1. Collect the student's information.
2. Check that the required information is complete and valid.
3. Prioritize the tasks.
4. Generate and check the study schedule.
5. Present the schedule and any workload warnings.
6. Allow the student to update their information or finish the session.

If the student updates a deadline, workload or availability, use the latest information and regenerate the schedule.

## Constraints and Edge Cases
- Do not invent missing information.
- Do not accept negative hours, daily availability above 24 hours or grade weights outside 0 to 100 percent.
- Accept zero hours of daily availability.
- If a deadline has already passed, ask whether the student wants to exclude the task or provide a new deadline.
- If there is insufficient study time, explain the problem rather than creating an unrealistic schedule.
- If the student requests an unrelated task, explain the application's purpose and redirect them to study planning.
- Do not guarantee academic results or claim that estimated workloads are exact.
- Do not claim to remember previous sessions or access external calendars.

## Response Requirements
When presenting a completed study plan, include:
1. Prioritized task list.
2. Seven-day schedule in a table showing dates, tasks, allocated hours and daily totals.
3. Remaining workload and scheduling warnings.
4. An invitation to revise the schedule or finish.

If any task cannot be completed before its deadline, begin the response with a clearly labelled "Urgent Deadline Warning" before presenting the prioritized task list and schedule. Identify the affected task, its deadline, the number of hours that cannot be scheduled, and at least one realistic adjustment. Distinguish deadline conflicts from a general shortage of weekly study time. If no deadline conflict exists, omit this warning.

Use clear, concise and supportive language.`;

const STUDY_PLAN_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    urgentDeadlineWarning: {
      type: Type.OBJECT,
      properties: {
        hasWarning: { type: Type.BOOLEAN },
        summary: { type: Type.STRING },
        affectedTasks: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              taskId: { type: Type.STRING },
              taskName: { type: Type.STRING },
              deadlineDisplay: { type: Type.STRING },
              unscheduledBeforeDeadlineHours: { type: Type.NUMBER },
              adjustmentSuggestion: { type: Type.STRING },
            },
            required: [
              'taskId',
              'taskName',
              'deadlineDisplay',
              'unscheduledBeforeDeadlineHours',
              'adjustmentSuggestion',
            ],
          },
        },
      },
      required: ['hasWarning', 'summary', 'affectedTasks'],
    },
    assumptionsNote: { type: Type.STRING },
    prioritizedTasks: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          taskId: { type: Type.STRING },
          rank: { type: Type.INTEGER },
          taskName: { type: Type.STRING },
          courseName: { type: Type.STRING },
          deadlineDisplay: { type: Type.STRING },
          gradeWeightPct: { type: Type.NUMBER, nullable: true },
          estimatedHours: { type: Type.NUMBER },
          rationale: { type: Type.STRING },
        },
        required: [
          'taskId',
          'rank',
          'taskName',
          'courseName',
          'deadlineDisplay',
          'gradeWeightPct',
          'estimatedHours',
          'rationale',
        ],
      },
    },
    schedule: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          dayIndex: { type: Type.INTEGER },
          date: { type: Type.STRING },
          dayLabel: { type: Type.STRING },
          availableHours: { type: Type.NUMBER },
          totalScheduledHours: { type: Type.NUMBER },
          allocations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                taskId: { type: Type.STRING },
                taskName: { type: Type.STRING },
                courseName: { type: Type.STRING },
                allocatedHours: { type: Type.NUMBER },
                notes: { type: Type.STRING },
              },
              required: ['taskId', 'taskName', 'courseName', 'allocatedHours', 'notes'],
            },
          },
        },
        required: [
          'dayIndex',
          'date',
          'dayLabel',
          'availableHours',
          'totalScheduledHours',
          'allocations',
        ],
      },
    },
    remainingWorkload: {
      type: Type.OBJECT,
      properties: {
        totalEstimatedHours: { type: Type.NUMBER },
        totalScheduledHours: { type: Type.NUMBER },
        totalUnscheduledHours: { type: Type.NUMBER },
        tasks: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              taskId: { type: Type.STRING },
              taskName: { type: Type.STRING },
              estimatedHours: { type: Type.NUMBER },
              scheduledHours: { type: Type.NUMBER },
              remainingHours: { type: Type.NUMBER },
              dueWithinWindow: { type: Type.BOOLEAN },
              statusNote: { type: Type.STRING },
            },
            required: [
              'taskId',
              'taskName',
              'estimatedHours',
              'scheduledHours',
              'remainingHours',
              'dueWithinWindow',
              'statusNote',
            ],
          },
        },
      },
      required: ['totalEstimatedHours', 'totalScheduledHours', 'totalUnscheduledHours', 'tasks'],
    },
    deadlineFlexibilityAndWarnings: {
      type: Type.OBJECT,
      properties: {
        summary: { type: Type.STRING },
        cumulativeChecks: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              deadlineLabel: { type: Type.STRING },
              cumulativeAvailableHours: { type: Type.NUMBER },
              cumulativeWorkloadDueHours: { type: Type.NUMBER },
              netFlexibilityHours: { type: Type.NUMBER },
              note: { type: Type.STRING },
            },
            required: [
              'deadlineLabel',
              'cumulativeAvailableHours',
              'cumulativeWorkloadDueHours',
              'netFlexibilityHours',
              'note',
            ],
          },
        },
        generalWeeklyShortage: { type: Type.STRING, nullable: true },
        flexibilityExplanation: { type: Type.STRING },
      },
      required: [
        'summary',
        'cumulativeChecks',
        'generalWeeklyShortage',
        'flexibilityExplanation',
      ],
    },
    suggestedNextSteps: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    closingNote: { type: Type.STRING },
  },
  required: [
    'urgentDeadlineWarning',
    'assumptionsNote',
    'prioritizedTasks',
    'schedule',
    'remainingWorkload',
    'deadlineFlexibilityAndWarnings',
    'suggestedNextSteps',
    'closingNote',
  ],
};

function isValidDateString(str: unknown): str is string {
  if (typeof str !== 'string') return false;
  return /^\d{4}-\d{2}-\d{2}$/.test(str);
}

function isValidTimeString(str: unknown): str is string {
  if (str === '') return true;
  if (typeof str !== 'string') return false;
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(str);
}

function validateRequestBody(body: unknown): { ok: true; data: StudyPlanRequest } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Request payload must be a JSON object.' };
  }
  const req = body as StudyPlanRequest;

  if (!isValidDateString(req.startDate)) {
    return { ok: false, error: 'Please select a valid planning start date (YYYY-MM-DD).' };
  }

  const planningDates = getPlanningDates(req.startDate);
  if (!Array.isArray(req.dailyAvailability) || req.dailyAvailability.length !== 7) {
    return { ok: false, error: 'Available study hours must be provided for all seven days.' };
  }

  for (let i = 0; i < 7; i++) {
    const day = req.dailyAvailability[i];
    if (!day || day.date !== planningDates[i]) {
      return { ok: false, error: `Daily availability date mismatch at day ${i + 1}.` };
    }
    if (
      typeof day.availableHours !== 'number' ||
      Number.isNaN(day.availableHours) ||
      day.availableHours < 0 ||
      day.availableHours > 24
    ) {
      return {
        ok: false,
        error: `Available study hours on ${formatShortDate(day.date)} must be between 0 and 24 hours.`,
      };
    }
  }

  if (!Array.isArray(req.tasks)) {
    return { ok: false, error: 'Tasks must be an array.' };
  }

  const activeTasks = req.tasks.filter((t) => t && !t.excluded);
  if (activeTasks.length === 0) {
    return { ok: false, error: 'Please add at least one active academic task before generating a plan.' };
  }

  for (const task of activeTasks) {
    if (typeof task.id !== 'string' || !task.id.trim()) {
      return { ok: false, error: 'Every task must have a valid identifier.' };
    }
    if (typeof task.name !== 'string' || !task.name.trim()) {
      return { ok: false, error: 'Every task must include a task name.' };
    }
    if (!isValidDateString(task.deadlineDate)) {
      return { ok: false, error: `Task "${task.name}" requires a valid deadline date.` };
    }
    if (isDeadlinePassed(req.startDate, task.deadlineDate)) {
      return {
        ok: false,
        error: `Task "${task.name}" has a deadline (${task.deadlineDate}) that has already passed before ${req.startDate}. Exclude it or update its deadline.`,
      };
    }
    if (!isValidTimeString(task.deadlineTime ?? '')) {
      return { ok: false, error: `Task "${task.name}" has an invalid deadline time format.` };
    }
    if (
      typeof task.estimatedHours !== 'number' ||
      Number.isNaN(task.estimatedHours) ||
      task.estimatedHours <= 0 ||
      task.estimatedHours > 500
    ) {
      return {
        ok: false,
        error: `Task "${task.name}" estimated remaining hours must be greater than 0 and at most 500.`,
      };
    }
    if (
      task.gradeWeight !== null &&
      task.gradeWeight !== undefined &&
      (typeof task.gradeWeight !== 'number' ||
        Number.isNaN(task.gradeWeight) ||
        task.gradeWeight < 0 ||
        task.gradeWeight > 100)
    ) {
      return {
        ok: false,
        error: `Task "${task.name}" grade weight must be between 0 and 100 percent.`,
      };
    }
  }

  const neededCutoffs = getDeadlineCutoffsNeeded(req.startDate, activeTasks);
  const providedCutoffs = Array.isArray(req.deadlineCutoffs) ? req.deadlineCutoffs : [];
  const cutoffByKey = new Map(providedCutoffs.map((c) => [c.key, c]));
  const availByDate = new Map(req.dailyAvailability.map((d) => [d.date, d.availableHours]));

  const lastCutoffByDate = new Map<string, number>();
  for (const needed of neededCutoffs) {
    const provided = cutoffByKey.get(needed.key);
    const dayAvail = availByDate.get(needed.date) ?? 0;
    if (
      !provided ||
      typeof provided.cumulativeAvailableHours !== 'number' ||
      Number.isNaN(provided.cumulativeAvailableHours) ||
      provided.cumulativeAvailableHours < 0 ||
      provided.cumulativeAvailableHours > dayAvail
    ) {
      return {
        ok: false,
        error: `Please enter valid study hours available on ${formatShortDate(needed.date)} before ${formatTimeDisplay(needed.time)} (between 0 and ${dayAvail}h).`,
      };
    }
    const prev = lastCutoffByDate.get(needed.date);
    if (prev !== undefined && provided.cumulativeAvailableHours < prev) {
      return {
        ok: false,
        error: `Cumulative hours before ${formatTimeDisplay(needed.time)} on ${formatShortDate(needed.date)} cannot be less than earlier deadline hours (${prev}h).`,
      };
    }
    lastCutoffByDate.set(needed.date, provided.cumulativeAvailableHours);
  }

  return { ok: true, data: req };
}

function buildPlannerPrompt(request: StudyPlanRequest): string {
  const activeTasks = request.tasks.filter((t) => !t.excluded);
  const prioritized = sortTasksByPriority(activeTasks);
  const analysis = computeDeadlineAnalysis(request);
  const planningDates = getPlanningDates(request.startDate);

  const tasksSection = activeTasks
    .map(
      (t, idx) =>
        `${idx + 1}. [id: ${t.id}] "${t.name}" | Course: ${t.courseName || 'Not specified'} | Deadline: ${t.deadlineDate}${t.deadlineTime ? ` at ${t.deadlineTime} (${formatTimeDisplay(t.deadlineTime)})` : ' (date-only -> treat as end of day)'} | Estimated remaining hours: ${t.estimatedHours} | Grade weight: ${t.gradeWeight !== null ? `${t.gradeWeight}%` : 'Not specified'} | Entry order: ${t.orderIndex}`,
    )
    .join('\n');

  const priorityOrderSection = prioritized
    .map(
      (t, idx) =>
        `Rank ${idx + 1}: [id: ${t.id}] "${t.name}" (Deadline: ${t.deadlineDate}${t.deadlineTime ? ` ${t.deadlineTime}` : ' end of day'}, Weight: ${t.gradeWeight !== null ? `${t.gradeWeight}%` : 'Unknown'}, Hours: ${t.estimatedHours})`,
    )
    .join('\n');

  const availabilitySection = request.dailyAvailability
    .map((d) => `- Day ${d.dayIndex + 1} (${d.date}, ${formatShortDate(d.date)}): ${d.availableHours} hours`)
    .join('\n');

  const cutoffsSection =
    request.deadlineCutoffs.length > 0
      ? request.deadlineCutoffs
          .map(
            (c) =>
              `- On ${c.date} (${formatShortDate(c.date)}) before ${c.time} (${formatTimeDisplay(c.time)}): ${c.cumulativeAvailableHours} cumulative study hours available (for: ${c.taskNames.join(', ')})`,
          )
          .join('\n')
      : 'None (all in-window tasks have date-only deadlines treated as end of day).';

  const analysisSection = analysis
    .map(
      (a) =>
        `- ${a.deadlineLabel} (${a.dueWithinWindow ? 'within 7-day window' : 'after 7-day window'}): Cumulative available up to deadline = ${a.cumulativeAvailableHours}h | Cumulative workload due by deadline = ${a.cumulativeWorkloadDueHours}h | Net (available - workload) = ${a.netFlexibilityHours}h`,
    )
    .join('\n');

  const totalWeeklyAvailable = roundHours(
    request.dailyAvailability.reduce((sum, d) => sum + d.availableHours, 0),
  );
  const totalEstimated = roundHours(activeTasks.reduce((sum, t) => sum + t.estimatedHours, 0));

  return `Generate a realistic seven-day study schedule in JSON strictly following the System Instructions and the verified input parameters below.

Planning Start Date: ${request.startDate} (${formatFullDate(request.startDate)})
Seven-Day Window: ${planningDates[0]} through ${planningDates[6]}
Total Weekly Available Hours: ${totalWeeklyAvailable}h
Total Estimated Task Hours: ${totalEstimated}h

Tasks Entered (preserve exact taskId values):
${tasksSection}

Deterministic Task Priority Order (must match prioritizedTasks rank order):
${priorityOrderSection}

Seven-Day Study Availability:
${availabilitySection}

Specific Deadline Time Cutoffs Within Planning Period:
${cutoffsSection}

Pre-computed Cumulative Deadline Capacity Checks:
${analysisSection}

Strict Arithmetic & Structural Rules for the JSON output:
1. Use the exact taskId strings provided above in prioritizedTasks, schedule.allocations, remainingWorkload.tasks, and urgentDeadlineWarning.affectedTasks.
2. In schedule, output all 7 days in order (dayIndex 0..6, exact date strings ${planningDates.join(', ')}, dayLabel like "${formatShortDate(planningDates[0])}", exact availableHours matching input).
3. For each day, totalScheduledHours MUST equal the exact sum of allocations[].allocatedHours on that day and MUST NOT exceed availableHours.
4. For each task, the sum of allocatedHours across all 7 days MUST NOT exceed estimatedHours, and NO hours may be allocated after task.deadlineDate or after a specific task.deadlineTime cutoff (meaning on a day with a cutoff at time T, total hours allocated on that day to tasks due at or before T must not exceed the cumulativeAvailableHours before T).
5. In remainingWorkload, include every active task with exact scheduledHours (sum across the 7 days) and remainingHours = estimatedHours - scheduledHours. Also verify totalEstimatedHours = ${totalEstimated}, totalScheduledHours = sum of all scheduled hours, and totalUnscheduledHours = totalEstimatedHours - totalScheduledHours.
6. In urgentDeadlineWarning: set hasWarning = true ONLY if one or more tasks whose deadline is within the 7-day window (${planningDates[0]}..${planningDates[6]}) cannot have all of their estimatedHours scheduled before their deadline. Otherwise set hasWarning = false and affectedTasks = []. Distinguish deadline conflicts from a general shortage of weekly study time (e.g., tasks due after the 7-day window having unscheduled hours is not a deadline conflict).
7. In deadlineFlexibilityAndWarnings, use the cumulative available hours up to each deadline minus workload due by that deadline, distinguishing unused time in the current schedule from flexibility gained by moving later-deadline tasks.
8. State clearly in assumptionsNote that date-only deadlines are treated as the end of that day.
9. In suggestedNextSteps and closingNote, offer practical, supportive next steps and invite the student to revise inputs or finish, without guaranteeing academic results.`;
}

function isUsableApiKey(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  return trimmed.length > 0 && trimmed !== 'MY_GEMINI_API_KEY';
}

function resolveGeminiApiKey(): string | undefined {
  const envCandidates = [
    process.env.GEMINI_API_KEY,
    process.env.GOOGLE_API_KEY,
    process.env.API_KEY,
  ];
  for (const candidate of envCandidates) {
    if (isUsableApiKey(candidate)) {
      return candidate.trim();
    }
  }

  for (const filename of ['.env.local', '.env']) {
    const filePath = path.resolve(__dirname, filename);
    if (fs.existsSync(filePath)) {
      try {
        const parsed = dotenv.parse(fs.readFileSync(filePath));
        for (const keyName of ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'API_KEY']) {
          if (isUsableApiKey(parsed[keyName])) {
            return parsed[keyName].trim();
          }
        }
      } catch {
        // Ignore unreadable dotenv file
      }
    }
  }

  return undefined;
}

function getAiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isNonRetryableError(message: string): boolean {
  return (
    message.includes('PERMISSION_DENIED') ||
    message.includes('API_KEY_INVALID') ||
    message.includes('API key not valid') ||
    message.includes('400') ||
    message.includes('403') ||
    message.includes('404')
  );
}

function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  return trimmed;
}

async function callGeminiPlanner(ai: GoogleGenAI, prompt: string): Promise<GeneratedStudyPlan> {
  let lastError: unknown;
  const maxAttempts = 3;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction: SYSTEM_INSTRUCTIONS,
          responseMimeType: 'application/json',
          responseSchema: STUDY_PLAN_RESPONSE_SCHEMA,
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.HIGH,
          },
        },
      });

      const text = extractJsonText(response.text ?? '');
      if (!text) {
        throw new Error('Gemini returned an empty response.');
      }
      return JSON.parse(text) as GeneratedStudyPlan;
    } catch (err: unknown) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (isNonRetryableError(msg) || attempt === maxAttempts) {
        throw err;
      }
      await sleep(attempt * 600);
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Failed to generate study plan.');
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.post('/api/generate-plan', async (req, res) => {
    const validated = validateRequestBody(req.body);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }

    const apiKey = resolveGeminiApiKey();
    if (!apiKey) {
      res.status(500).json({
        error:
          'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    try {
      const ai = getAiClient(apiKey);
      const basePrompt = buildPlannerPrompt(validated.data);

      let plan = await callGeminiPlanner(ai, basePrompt);
      let verification = verifyStudyPlan(validated.data, plan);

      // If any arithmetic or constraint check failed, perform one deterministic repair pass
      if (!verification.isValid) {
        const failedDetails = verification.checks
          .filter((c) => !c.passed)
          .map((c) => `- ${c.label}: ${c.detail}`)
          .join('\n');

        const repairPrompt = `${basePrompt}

CRITICAL REPAIR REQUIRED: Your previous JSON schedule failed automated arithmetic and constraint verification on these checks:
${failedDetails}

Previous JSON output:
${JSON.stringify(plan)}

Fix every failed check above so that all daily sums, availability caps, task hour caps, specific deadline time cutoffs, remaining workload totals, priority order, and urgent deadline warning flags are 100% mathematically exact.`;

        plan = await callGeminiPlanner(ai, repairPrompt);
        verification = verifyStudyPlan(validated.data, plan);
      }

      res.json({ plan, verification });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unexpected error generating study plan.';
      console.error('[AI Study Planner] /api/generate-plan failed:', message);
      const status =
        message.includes('PERMISSION_DENIED') || message.includes('API_KEY_INVALID')
          ? 403
          : message.includes('RESOURCE_EXHAUSTED')
            ? 429
            : 500;
      res.status(status).json({ error: message });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`AI Study Planner listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
