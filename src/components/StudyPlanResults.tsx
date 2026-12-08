import { useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Info,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { roundHours } from '../shared/planner.ts';
import type {
  GeneratedStudyPlan,
  PlanVerificationResult,
} from '../shared/planner.ts';

interface StudyPlanResultsProps {
  plan: GeneratedStudyPlan;
  verification: PlanVerificationResult;
  isStale: boolean;
  isGenerating: boolean;
  onRegenerate: () => void;
  onRequestReset: () => void;
}

export function StudyPlanResults({
  plan,
  verification,
  isStale,
  isGenerating,
  onRegenerate,
  onRequestReset,
}: StudyPlanResultsProps) {
  const [showChecks, setShowChecks] = useState(!verification.isValid);
  const passedCount = verification.checks.filter((c) => c.passed).length;

  return (
    <div id="study-plan-results" className="space-y-8">
      {/* Stale warning if user edited inputs since generation */}
      {isStale && (
        <div
          role="status"
          className="bg-navy-50 border border-navy-200 rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <Info className="w-5 h-5 text-navy-800 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-slate-900">
                Your tasks or availability changed
              </p>
              <p className="text-xs text-slate-600 mt-0.5">
                Regenerate the study plan to reflect your latest deadlines, hours, and availability.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRegenerate}
            disabled={isGenerating}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-navy-800 hover:bg-navy-900 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Update Schedule
          </button>
        </div>
      )}

      {/* Code-based Arithmetic & Constraint Verification Banner */}
      <div
        role="region"
        aria-label="Schedule verification status"
        className={`rounded-xl border px-5 py-4 ${
          verification.isValid
            ? 'bg-emerald-50/70 border-emerald-200'
            : 'bg-red-50 border-red-300'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            {verification.isValid ? (
              <ShieldCheck
                className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5"
                aria-hidden="true"
              />
            ) : (
              <ShieldAlert
                className="w-5 h-5 text-red-700 shrink-0 mt-0.5"
                aria-hidden="true"
              />
            )}
            <div>
              <p
                className={`text-sm font-semibold ${
                  verification.isValid ? 'text-emerald-950' : 'text-red-950'
                }`}
              >
                {verification.isValid
                  ? 'Arithmetic & Deadline Checks Verified'
                  : 'Verification Failed — Schedule Not Verified'}
              </p>
              <p
                className={`text-xs mt-0.5 ${
                  verification.isValid ? 'text-emerald-800' : 'text-red-800'
                }`}
              >
                {verification.isValid
                  ? `All ${passedCount} of ${verification.checks.length} code-based checks passed for daily limits, task caps, remaining hours, and deadlines.`
                  : `${verification.checks.length - passedCount} check(s) failed verification. Do not rely on unverified totals below; regenerate or review the flagged discrepancies.`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowChecks((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              verification.isValid
                ? 'bg-white text-emerald-900 border-emerald-200 hover:bg-emerald-50'
                : 'bg-white text-red-900 border-red-200 hover:bg-red-50'
            }`}
          >
            <span>
              {showChecks ? 'Hide' : 'View'} Checks ({passedCount}/{verification.checks.length})
            </span>
            {showChecks ? (
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>
        </div>

        {showChecks && (
          <ul className="mt-4 pt-3 border-t border-slate-200/70 space-y-2">
            {verification.checks.map((check) => (
              <li
                key={check.id}
                className="flex items-start gap-2.5 text-xs bg-white/90 border border-slate-200 rounded-lg px-3.5 py-2.5"
              >
                {check.passed ? (
                  <CheckCircle2
                    className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                ) : (
                  <AlertOctagon
                    className="w-4 h-4 text-red-700 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                )}
                <div>
                  <span className="font-semibold text-slate-900">
                    {check.label} — {check.passed ? 'Passed' : 'Failed'}
                  </span>
                  <p className="text-slate-600 mt-0.5">{check.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* 1. Urgent Deadline Warning (ONLY rendered when a task cannot be completed before its deadline) */}
      {plan.urgentDeadlineWarning?.hasWarning && (
        <section
          aria-labelledby="urgent-warning-heading"
          role="alert"
          className="bg-red-50 border border-red-200 rounded-xl p-6"
        >
          <div className="flex items-start gap-3">
            <AlertOctagon
              className="w-6 h-6 text-red-700 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="flex-1 min-w-0">
              <h2
                id="urgent-warning-heading"
                className="text-lg font-semibold text-red-950 tracking-tight"
              >
                Urgent Deadline Warning
              </h2>
              <p className="text-sm text-red-900 mt-1 leading-relaxed">
                {plan.urgentDeadlineWarning.summary}
              </p>

              {plan.urgentDeadlineWarning.affectedTasks?.length > 0 && (
                <div className="mt-4 divide-y divide-red-200 bg-white border border-red-200 rounded-lg overflow-hidden">
                  {plan.urgentDeadlineWarning.affectedTasks.map((item) => (
                    <div key={`${item.taskId}-${item.taskName}`} className="p-4">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h3 className="text-sm font-semibold text-slate-900">{item.taskName}</h3>
                        <span className="text-xs font-mono tabular-nums font-semibold text-red-700">
                          {item.unscheduledBeforeDeadlineHours}h cannot be scheduled before deadline
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 mt-1">
                        Deadline: <span className="font-medium">{item.deadlineDisplay}</span>
                      </p>
                      <p className="text-xs text-slate-800 mt-2">
                        <span className="font-semibold">Suggested adjustment:</span>{' '}
                        {item.adjustmentSuggestion}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* 2. Prioritized Task List */}
      <section
        aria-labelledby="priority-heading"
        className="bg-white border border-slate-200 rounded-xl overflow-hidden"
      >
        <div className="px-6 py-5 border-b border-slate-200">
          <h2
            id="priority-heading"
            className="text-lg font-semibold text-slate-900 tracking-tight"
          >
            Prioritized Task List
          </h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Ordered by earliest deadline, with highest grade weight breaking exact deadline ties
            when all tied weights are known.
          </p>
          {plan.assumptionsNote && (
            <p className="text-xs text-navy-800 bg-navy-50 border border-navy-100 rounded-lg px-3.5 py-2 mt-3">
              {plan.assumptionsNote}
            </p>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                <th className="py-3 px-6 w-16">Rank</th>
                <th className="py-3 px-4">Task &amp; Course</th>
                <th className="py-3 px-4">Deadline</th>
                <th className="py-3 px-4 text-right">Weight</th>
                <th className="py-3 px-4 text-right">Est. Hours</th>
                <th className="py-3 px-6">Priority Rationale</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {plan.prioritizedTasks.map((item) => (
                <tr key={item.taskId} className="hover:bg-slate-50/50">
                  <td className="py-3.5 px-6 font-mono tabular-nums font-semibold text-navy-800">
                    #{item.rank}
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="font-semibold text-slate-900">{item.taskName}</div>
                    {item.courseName && (
                      <div className="text-xs text-slate-500 mt-0.5">{item.courseName}</div>
                    )}
                  </td>
                  <td className="py-3.5 px-4 text-xs text-slate-700 whitespace-nowrap">
                    {item.deadlineDisplay}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-slate-700">
                    {item.gradeWeightPct !== null ? `${item.gradeWeightPct}%` : '—'}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                    {item.estimatedHours}h
                  </td>
                  <td className="py-3.5 px-6 text-xs text-slate-600 leading-relaxed max-w-xs">
                    {item.rationale}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 3. Seven-Day Study Schedule */}
      <section
        aria-labelledby="schedule-heading"
        className="bg-white border border-slate-200 rounded-xl overflow-hidden"
      >
        <div className="px-6 py-5 border-b border-slate-200">
          <h2
            id="schedule-heading"
            className="text-lg font-semibold text-slate-900 tracking-tight"
          >
            Seven-Day Study Schedule
          </h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Daily study blocks allocated within your available hours and before each deadline.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                <th className="py-3 px-6 w-44">Date</th>
                <th className="py-3 px-4">Scheduled Study Blocks</th>
                <th className="py-3 px-4 text-right w-32">Scheduled</th>
                <th className="py-3 px-6 text-right w-32">Available</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {plan.schedule.map((day) => {
                const activeAllocs = day.allocations.filter((a) => a.allocatedHours > 0);
                return (
                  <tr key={day.date} className="align-top hover:bg-slate-50/40">
                    <td className="py-4 px-6 whitespace-nowrap">
                      <div className="font-semibold text-slate-900">{day.dayLabel}</div>
                      <div className="text-xs font-mono tabular-nums text-slate-500 mt-0.5">
                        Day {day.dayIndex + 1} · {day.date}
                      </div>
                    </td>
                    <td className="py-4 px-4">
                      {day.availableHours === 0 ? (
                        <span className="text-xs text-slate-500">
                          Unavailable (0h entered) — no study scheduled
                        </span>
                      ) : activeAllocs.length === 0 ? (
                        <span className="text-xs text-slate-500">
                          Open study day (no tasks allocated)
                        </span>
                      ) : (
                        <ul className="space-y-2.5">
                          {activeAllocs.map((alloc, aIdx) => (
                            <li
                              key={`${day.date}-${alloc.taskId}-${aIdx}`}
                              className="flex items-start justify-between gap-4 pb-2 last:pb-0 border-b last:border-b-0 border-slate-100"
                            >
                              <div className="min-w-0">
                                <div className="font-medium text-slate-900">
                                  {alloc.taskName}
                                  {alloc.courseName && (
                                    <span className="text-xs font-normal text-slate-500 ml-2">
                                      {alloc.courseName}
                                    </span>
                                  )}
                                </div>
                                {alloc.notes && (
                                  <p className="text-xs text-slate-600 mt-0.5">{alloc.notes}</p>
                                )}
                              </div>
                              <span className="font-mono tabular-nums text-xs font-semibold text-navy-800 shrink-0">
                                {alloc.allocatedHours}h
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                    <td className="py-4 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                      {day.totalScheduledHours}h
                    </td>
                    <td className="py-4 px-6 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {day.availableHours}h
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* 4. Daily Scheduled Hours Compared with Available Hours */}
      <section
        aria-labelledby="daily-comparison-heading"
        className="bg-white border border-slate-200 rounded-xl overflow-hidden"
      >
        <div className="px-6 py-5 border-b border-slate-200">
          <h2
            id="daily-comparison-heading"
            className="text-lg font-semibold text-slate-900 tracking-tight"
          >
            Daily Scheduled vs. Available Hours
          </h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Comparison of allocated study time against your daily capacity across the week.
          </p>
        </div>

        <div className="p-6 space-y-3.5">
          {plan.schedule.map((day) => {
            const pct =
              day.availableHours > 0
                ? Math.min(100, Math.round((day.totalScheduledHours / day.availableHours) * 100))
                : 0;
            const unused = roundHours(Math.max(0, day.availableHours - day.totalScheduledHours));

            return (
              <div
                key={`cmp-${day.date}`}
                className="grid grid-cols-1 sm:grid-cols-12 items-center gap-2 sm:gap-4"
              >
                <div className="sm:col-span-3 text-sm font-medium text-slate-800">
                  {day.dayLabel}
                </div>
                <div className="sm:col-span-6">
                  <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden border border-slate-200/80">
                    <div
                      className="h-full bg-navy-800 rounded-full transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
                <div className="sm:col-span-3 text-right font-mono tabular-nums text-xs text-slate-700">
                  <span className="font-semibold text-slate-900">{day.totalScheduledHours}h</span>
                  <span className="text-slate-400"> / </span>
                  <span>{day.availableHours}h</span>
                  <span className="text-slate-400 ml-2">({unused}h unused)</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 5. Remaining Workload */}
      <section
        aria-labelledby="remaining-heading"
        className="bg-white border border-slate-200 rounded-xl overflow-hidden"
      >
        <div className="px-6 py-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2
              id="remaining-heading"
              className="text-lg font-semibold text-slate-900 tracking-tight"
            >
              Remaining Workload
            </h2>
            <p className="text-sm text-slate-600 mt-0.5">
              Hours covered in this seven-day schedule versus hours still unscheduled.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 font-mono tabular-nums text-xs">
            <div>
              <span className="text-slate-500">Estimated: </span>
              <span className="font-semibold text-slate-900">
                {plan.remainingWorkload.totalEstimatedHours}h
              </span>
            </div>
            <div>
              <span className="text-slate-500">Scheduled: </span>
              <span className="font-semibold text-navy-800">
                {plan.remainingWorkload.totalScheduledHours}h
              </span>
            </div>
            <div>
              <span className="text-slate-500">Remaining: </span>
              <span
                className={`font-semibold ${
                  plan.remainingWorkload.totalUnscheduledHours > 0
                    ? 'text-amber-800'
                    : 'text-emerald-700'
                }`}
              >
                {plan.remainingWorkload.totalUnscheduledHours}h
              </span>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                <th className="py-3 px-6">Task</th>
                <th className="py-3 px-4 text-right">Estimated</th>
                <th className="py-3 px-4 text-right">Scheduled</th>
                <th className="py-3 px-4 text-right">Remaining</th>
                <th className="py-3 px-6">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {plan.remainingWorkload.tasks.map((t) => (
                <tr key={t.taskId} className="hover:bg-slate-50/50">
                  <td className="py-3.5 px-6 font-medium text-slate-900">{t.taskName}</td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700">
                    {t.estimatedHours}h
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums font-medium text-navy-800">
                    {t.scheduledHours}h
                  </td>
                  <td
                    className={`py-3.5 px-4 text-right font-mono tabular-nums font-semibold ${
                      t.remainingHours > 0
                        ? t.dueWithinWindow
                          ? 'text-red-700'
                          : 'text-amber-800'
                        : 'text-emerald-700'
                    }`}
                  >
                    {t.remainingHours}h
                  </td>
                  <td className="py-3.5 px-6 text-xs text-slate-600">{t.statusNote}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 6. Deadline Flexibility and Scheduling Warnings */}
      <section
        aria-labelledby="flexibility-heading"
        className="bg-white border border-slate-200 rounded-xl overflow-hidden"
      >
        <div className="px-6 py-5 border-b border-slate-200">
          <h2
            id="flexibility-heading"
            className="text-lg font-semibold text-slate-900 tracking-tight"
          >
            Deadline Flexibility &amp; Scheduling Warnings
          </h2>
          <p className="text-sm text-slate-600 mt-1 leading-relaxed">
            {plan.deadlineFlexibilityAndWarnings.summary}
          </p>
        </div>

        <div className="p-6 space-y-5">
          {plan.deadlineFlexibilityAndWarnings.generalWeeklyShortage && (
            <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg flex items-start gap-3">
              <AlertTriangle
                className="w-5 h-5 text-amber-700 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div>
                <p className="text-sm font-semibold text-amber-950">Weekly Capacity Notice</p>
                <p className="text-xs text-amber-900 mt-1 leading-relaxed">
                  {plan.deadlineFlexibilityAndWarnings.generalWeeklyShortage}
                </p>
              </div>
            </div>
          )}

          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Deadline Milestone</th>
                  <th className="py-2.5 px-4 text-right">Cum. Available</th>
                  <th className="py-2.5 px-4 text-right">Cum. Workload Due</th>
                  <th className="py-2.5 px-4 text-right">Net Margin</th>
                  <th className="py-2.5 px-4">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {plan.deadlineFlexibilityAndWarnings.cumulativeChecks.map((chk, idx) => (
                  <tr key={`${chk.deadlineLabel}-${idx}`}>
                    <td className="py-3 px-4 font-medium text-slate-900">{chk.deadlineLabel}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {chk.cumulativeAvailableHours}h
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {chk.cumulativeWorkloadDueHours}h
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono tabular-nums font-semibold ${
                        chk.netFlexibilityHours < 0
                          ? 'text-red-700'
                          : chk.netFlexibilityHours === 0
                            ? 'text-amber-800'
                            : 'text-emerald-700'
                      }`}
                    >
                      {chk.netFlexibilityHours >= 0 ? '+' : ''}
                      {chk.netFlexibilityHours}h
                    </td>
                    <td className="py-3 px-4 text-slate-600">{chk.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="text-sm text-slate-700 leading-relaxed bg-slate-50 border border-slate-200 rounded-lg p-4">
            <span className="font-semibold text-slate-900 block mb-1">
              Flexibility Breakdown
            </span>
            {plan.deadlineFlexibilityAndWarnings.flexibilityExplanation}
          </div>
        </div>
      </section>

      {/* 7. Suggested Next Steps & Revision Controls */}
      <section
        aria-labelledby="next-steps-heading"
        className="bg-white border border-slate-200 rounded-xl p-6"
      >
        <h2
          id="next-steps-heading"
          className="text-lg font-semibold text-slate-900 tracking-tight"
        >
          Suggested Next Steps
        </h2>
        <ul className="mt-3 space-y-2 list-disc list-inside text-sm text-slate-700">
          {plan.suggestedNextSteps.map((step, idx) => (
            <li key={idx} className="leading-relaxed">
              {step}
            </li>
          ))}
        </ul>

        <div className="mt-5 pt-5 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <p className="text-sm text-slate-600 leading-relaxed">{plan.closingNote}</p>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onRegenerate}
              disabled={isGenerating}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-navy-800 hover:bg-navy-900 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              Regenerate Schedule
            </button>
            <button
              type="button"
              onClick={onRequestReset}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              Reset Plan
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
