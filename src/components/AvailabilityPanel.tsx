import { Clock } from 'lucide-react';
import {
  formatShortDate,
  formatTimeDisplay,
  getDeadlineCutoffsNeeded,
  getPlanningDates,
} from '../shared/planner.ts';
import type { StudyTaskInput } from '../shared/planner.ts';

interface AvailabilityPanelProps {
  startDate: string;
  dailyHoursStrings: string[];
  onDailyHourChange: (dayIndex: number, value: string) => void;
  tasks: StudyTaskInput[];
  cutoffHoursMap: Record<string, string>;
  onCutoffHourChange: (key: string, value: string) => void;
}

export function AvailabilityPanel({
  startDate,
  dailyHoursStrings,
  onDailyHourChange,
  tasks,
  cutoffHoursMap,
  onCutoffHourChange,
}: AvailabilityPanelProps) {
  const planningDates = getPlanningDates(startDate);
  const neededCutoffs = getDeadlineCutoffsNeeded(startDate, tasks);

  const totalWeeklyHours =
    Math.round(
      dailyHoursStrings.reduce((sum, raw) => {
        const n = Number(raw);
        return sum + (raw.trim() !== '' && !Number.isNaN(n) && n >= 0 ? n : 0);
      }, 0) * 100,
    ) / 100;

  return (
    <section
      id="availability-section"
      aria-labelledby="availability-heading"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
    >
      <div className="px-6 py-5 border-b border-slate-200 flex items-center justify-between gap-4">
        <div>
          <h2
            id="availability-heading"
            className="text-lg font-semibold text-slate-900 tracking-tight"
          >
            Study Availability
          </h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Enter 0 to 24 hours per day. Enter 0 on days you cannot study.
          </p>
        </div>
        <div className="text-right font-mono tabular-nums text-xs text-slate-600 shrink-0">
          <span className="font-semibold text-navy-800">{totalWeeklyHours}h</span>
          <span className="ml-1">available</span>
        </div>
      </div>

      <div className="divide-y divide-slate-200">
        {planningDates.map((dateStr, dayIndex) => {
          const rawVal = dailyHoursStrings[dayIndex] ?? '';
          const parsedVal = Number(rawVal);
          const isInvalid =
            rawVal.trim() !== '' && (Number.isNaN(parsedVal) || parsedVal < 0 || parsedVal > 24);

          return (
            <div
              key={dateStr}
              className="px-6 py-3 flex items-center justify-between gap-4 hover:bg-slate-50/50 transition-colors"
            >
              <label
                htmlFor={`avail-day-${dayIndex}`}
                className="text-sm text-slate-800 flex items-baseline gap-2.5 cursor-pointer"
              >
                <span className="font-mono tabular-nums text-xs text-slate-400 w-10 shrink-0">
                  Day {dayIndex + 1}
                </span>
                <span className="font-medium">{formatShortDate(dateStr)}</span>
              </label>

              <div className="flex items-center gap-2 shrink-0">
                <input
                  id={`avail-day-${dayIndex}`}
                  type="number"
                  min="0"
                  max="24"
                  step="0.5"
                  value={rawVal}
                  onChange={(e) => onDailyHourChange(dayIndex, e.target.value)}
                  placeholder="0"
                  aria-invalid={isInvalid}
                  className={`w-24 px-3 py-2 text-sm text-right font-mono tabular-nums bg-white border rounded-lg text-slate-900 focus:outline-none focus:ring-2 transition-colors ${
                    isInvalid
                      ? 'border-red-400 focus:ring-red-500'
                      : 'border-slate-300 focus:ring-navy-700 focus:border-navy-700'
                  }`}
                />
                <span className="text-xs text-slate-500 w-6">hrs</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Specific Deadline Time Availability Sub-panel */}
      {neededCutoffs.length > 0 && (
        <div className="p-6 bg-navy-50/60 border-t border-slate-200">
          <div className="flex items-start gap-2.5 mb-3">
            <Clock className="w-4 h-4 text-navy-800 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Hours Available Before Specific Deadline Times
              </h3>
              <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                You entered tasks with specific deadline times during this 7-day period. Specify how
                many of that day&apos;s available study hours occur before each deadline time. If
                multiple deadlines fall on the same day, enter cumulative hours from the start of
                that day.
              </p>
            </div>
          </div>

          <div className="space-y-3 mt-4">
            {neededCutoffs.map((cutoff) => {
              const rawDayAvail = dailyHoursStrings[cutoff.dayIndex] ?? '';
              const dayAvail = Number(rawDayAvail);
              const valStr = cutoffHoursMap[cutoff.key] ?? '';
              const valNum = Number(valStr);
              const exceedsDay =
                valStr.trim() !== '' &&
                !Number.isNaN(valNum) &&
                !Number.isNaN(dayAvail) &&
                valNum > dayAvail;

              return (
                <div
                  key={cutoff.key}
                  className="bg-white border border-slate-200 rounded-lg p-3.5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <label
                      htmlFor={`cutoff-${cutoff.key}`}
                      className="text-xs text-slate-700 flex-1"
                    >
                      <span className="block font-semibold text-slate-900">
                        {cutoff.isMultipleOnSameDay
                          ? `Cumulative hours on ${formatShortDate(cutoff.date)} before ${formatTimeDisplay(cutoff.time)}`
                          : `Hours on ${formatShortDate(cutoff.date)} before ${formatTimeDisplay(cutoff.time)}`}
                      </span>
                      <span className="block text-slate-500 mt-0.5">
                        For: {cutoff.taskNames.join(', ')} (day total:{' '}
                        <span className="font-mono tabular-nums">
                          {rawDayAvail.trim() === '' ? '—' : `${rawDayAvail}h`}
                        </span>
                        )
                      </span>
                    </label>

                    <div className="flex items-center gap-2 shrink-0">
                      <input
                        id={`cutoff-${cutoff.key}`}
                        type="number"
                        min="0"
                        max="24"
                        step="0.5"
                        value={valStr}
                        onChange={(e) => onCutoffHourChange(cutoff.key, e.target.value)}
                        placeholder="Req."
                        className={`w-24 px-3 py-2 text-sm text-right font-mono tabular-nums bg-white border rounded-lg text-slate-900 focus:outline-none focus:ring-2 transition-colors ${
                          exceedsDay
                            ? 'border-red-400 focus:ring-red-500'
                            : 'border-slate-300 focus:ring-navy-700 focus:border-navy-700'
                        }`}
                      />
                      <span className="text-xs text-slate-500 w-6">hrs</span>
                    </div>
                  </div>
                  {exceedsDay && (
                    <p className="mt-1.5 text-xs text-red-700">
                      Cannot exceed total availability on {formatShortDate(cutoff.date)} (
                      {rawDayAvail || 0}h).
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
