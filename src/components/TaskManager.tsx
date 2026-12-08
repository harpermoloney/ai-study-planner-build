import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatShortDate,
  formatTimeDisplay,
  isDeadlinePassed,
} from '../shared/planner.ts';
import type { StudyTaskInput } from '../shared/planner.ts';

interface TaskManagerProps {
  startDate: string;
  tasks: StudyTaskInput[];
  onAddTask: (task: Omit<StudyTaskInput, 'id' | 'orderIndex'>) => void;
  onUpdateTask: (id: string, updates: Partial<StudyTaskInput>) => void;
  onRemoveTask: (id: string) => void;
  onLoadSample: () => void;
}

interface TaskFormState {
  name: string;
  courseName: string;
  deadlineDate: string;
  deadlineTime: string;
  estimatedHours: string;
  gradeWeight: string;
}

const emptyForm = (defaultDate: string): TaskFormState => ({
  name: '',
  courseName: '',
  deadlineDate: defaultDate,
  deadlineTime: '',
  estimatedHours: '',
  gradeWeight: '',
});

export function TaskManager({
  startDate,
  tasks,
  onAddTask,
  onUpdateTask,
  onRemoveTask,
  onLoadSample,
}: TaskManagerProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<TaskFormState>(() => emptyForm(startDate));
  const [formError, setFormError] = useState<string | null>(null);

  const startEditing = (task: StudyTaskInput) => {
    setEditingId(task.id);
    setForm({
      name: task.name,
      courseName: task.courseName,
      deadlineDate: task.deadlineDate,
      deadlineTime: task.deadlineTime,
      estimatedHours: String(task.estimatedHours),
      gradeWeight: task.gradeWeight !== null ? String(task.gradeWeight) : '',
    });
    setFormError(null);
  };

  const cancelEditing = () => {
    setEditingId(null);
    setForm(emptyForm(startDate));
    setFormError(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = form.name.trim();
    if (!trimmedName) {
      setFormError('Task name is required.');
      return;
    }
    if (!form.deadlineDate) {
      setFormError('Deadline date is required.');
      return;
    }

    const hours = Number(form.estimatedHours);
    if (!form.estimatedHours.trim() || Number.isNaN(hours) || hours <= 0) {
      setFormError('Estimated remaining hours must be greater than 0.');
      return;
    }
    if (hours > 500) {
      setFormError('Estimated remaining hours cannot exceed 500.');
      return;
    }

    let parsedWeight: number | null = null;
    if (form.gradeWeight.trim() !== '') {
      const w = Number(form.gradeWeight);
      if (Number.isNaN(w) || w < 0 || w > 100) {
        setFormError('Grade weight percentage must be between 0 and 100.');
        return;
      }
      parsedWeight = Math.round(w * 100) / 100;
    }

    const payload = {
      name: trimmedName,
      courseName: form.courseName.trim(),
      deadlineDate: form.deadlineDate,
      deadlineTime: form.deadlineTime,
      estimatedHours: Math.round(hours * 100) / 100,
      gradeWeight: parsedWeight,
      excluded: false,
    };

    if (editingId) {
      onUpdateTask(editingId, payload);
      setEditingId(null);
      setForm(emptyForm(startDate));
    } else {
      onAddTask(payload);
      setForm(emptyForm(startDate));
    }
    setFormError(null);
  };

  const activeTasks = tasks.filter((t) => !t.excluded);
  const totalEstimatedHours =
    Math.round(activeTasks.reduce((sum, t) => sum + t.estimatedHours, 0) * 100) / 100;

  return (
    <section
      id="tasks-section"
      aria-labelledby="tasks-heading"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
    >
      <div className="px-6 py-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2
            id="tasks-heading"
            className="text-lg font-semibold text-slate-900 tracking-tight"
          >
            Academic Tasks
          </h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Add assignments, exams, and readings. Date-only deadlines default to end of day.
          </p>
        </div>
        <div className="text-right font-mono tabular-nums text-xs text-slate-600">
          <span>{activeTasks.length} active</span>
          <span className="mx-2 text-slate-300" aria-hidden="true">
            ·
          </span>
          <span className="font-semibold text-navy-800">{totalEstimatedHours}h total</span>
        </div>
      </div>

      {/* Add / Edit Task Form */}
      <form onSubmit={handleSubmit} className="p-6 bg-slate-50/60 border-b border-slate-200">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold text-slate-800">
            {editingId ? 'Edit Academic Task' : 'New Academic Task'}
          </h3>
          {editingId && (
            <button
              type="button"
              onClick={cancelEditing}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 px-2.5 py-1.5 rounded-md hover:bg-slate-200/70 transition-colors cursor-pointer whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              Cancel Edit
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label
              htmlFor="task-name"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              Task Name <span className="text-red-600">*</span>
            </label>
            <input
              id="task-name"
              type="text"
              value={form.name}
              onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
              placeholder="e.g., Linear Algebra Midterm Review"
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-navy-700 focus:border-navy-700 transition-colors"
            />
          </div>

          <div>
            <label
              htmlFor="task-course"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              Course Name <span className="text-slate-400 font-normal">(optional)</span>
            </label>
            <input
              id="task-course"
              type="text"
              value={form.courseName}
              onChange={(e) => setForm((prev) => ({ ...prev, courseName: e.target.value }))}
              placeholder="e.g., MATH 240"
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-navy-700 focus:border-navy-700 transition-colors"
            />
          </div>

          <div>
            <label
              htmlFor="task-hours"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              Estimated Remaining Hours <span className="text-red-600">*</span>
            </label>
            <input
              id="task-hours"
              type="number"
              min="0.25"
              max="500"
              step="0.25"
              value={form.estimatedHours}
              onChange={(e) => setForm((prev) => ({ ...prev, estimatedHours: e.target.value }))}
              placeholder="e.g., 4.5"
              className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-navy-700 focus:border-navy-700 transition-colors"
            />
          </div>

          <div>
            <label
              htmlFor="task-deadline-date"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              Deadline Date <span className="text-red-600">*</span>
            </label>
            <input
              id="task-deadline-date"
              type="date"
              value={form.deadlineDate}
              onChange={(e) => setForm((prev) => ({ ...prev, deadlineDate: e.target.value }))}
              className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-navy-700 focus:border-navy-700 transition-colors"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="task-deadline-time"
                className="block text-sm font-medium text-slate-700"
              >
                Deadline Time <span className="text-slate-400 font-normal">(optional)</span>
              </label>
              {form.deadlineTime && (
                <button
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, deadlineTime: '' }))}
                  className="text-xs text-navy-700 hover:text-navy-900 underline cursor-pointer"
                >
                  Clear time
                </button>
              )}
            </div>
            <input
              id="task-deadline-time"
              type="time"
              value={form.deadlineTime}
              onChange={(e) => setForm((prev) => ({ ...prev, deadlineTime: e.target.value }))}
              className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-navy-700 focus:border-navy-700 transition-colors"
            />
          </div>

          <div>
            <label
              htmlFor="task-weight"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              Grade Weight % <span className="text-slate-400 font-normal">(optional)</span>
            </label>
            <input
              id="task-weight"
              type="number"
              min="0"
              max="100"
              step="0.5"
              value={form.gradeWeight}
              onChange={(e) => setForm((prev) => ({ ...prev, gradeWeight: e.target.value }))}
              placeholder="0 – 100"
              className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-navy-700 focus:border-navy-700 transition-colors"
            />
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-navy-800 hover:bg-navy-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-navy-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap min-h-[42px]"
            >
              {editingId ? (
                <>
                  <Check className="w-4 h-4" aria-hidden="true" />
                  Save Task Changes
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  Add Task
                </>
              )}
            </button>
          </div>
        </div>

        {formError && (
          <p
            role="alert"
            className="mt-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2"
          >
            {formError}
          </p>
        )}
      </form>

      {/* Task List */}
      {tasks.length === 0 ? (
        <div className="px-6 py-10 text-center">
          <p className="text-sm font-medium text-slate-800">No academic tasks added yet</p>
          <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
            Add your upcoming exams, problem sets, essays, or readings above, or load a sample
            university week to see how the planner works.
          </p>
          <button
            type="button"
            onClick={onLoadSample}
            className="mt-4 inline-flex items-center justify-center px-4 py-2 text-sm font-medium text-navy-800 bg-navy-50 hover:bg-navy-100 border border-navy-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            Load Sample Tasks
          </button>
        </div>
      ) : (
        <ul className="divide-y divide-slate-200" aria-label="Added academic tasks">
          {tasks.map((task, idx) => {
            const passed = isDeadlinePassed(startDate, task.deadlineDate);
            const isEditingThis = editingId === task.id;
            return (
              <li
                key={task.id}
                className={`px-6 py-4 transition-colors ${
                  task.excluded
                    ? 'bg-slate-50/70 opacity-75'
                    : isEditingThis
                      ? 'bg-navy-50/50'
                      : 'hover:bg-slate-50/60'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2.5">
                      <span className="font-mono tabular-nums text-xs text-slate-400 shrink-0">
                        #{idx + 1}
                      </span>
                      <h3
                        className={`text-sm font-semibold ${
                          task.excluded ? 'line-through text-slate-500' : 'text-slate-900'
                        }`}
                      >
                        {task.name}
                      </h3>
                    </div>

                    <div className="mt-1 pl-6 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
                      {task.courseName && (
                        <>
                          <span className="font-medium text-slate-700">{task.courseName}</span>
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                        </>
                      )}
                      <span className="font-mono tabular-nums">
                        Due {formatShortDate(task.deadlineDate)}
                        {task.deadlineTime
                          ? ` at ${formatTimeDisplay(task.deadlineTime)}`
                          : ' (End of day)'}
                      </span>
                      <span className="text-slate-300" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-mono tabular-nums font-medium text-slate-800">
                        {task.estimatedHours}h remaining
                      </span>
                      {task.gradeWeight !== null && (
                        <>
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-mono tabular-nums">
                            {task.gradeWeight}% grade weight
                          </span>
                        </>
                      )}
                      {task.excluded && (
                        <>
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-medium text-slate-500">Excluded from plan</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 pl-6 sm:pl-0 shrink-0">
                    {task.excluded ? (
                      <button
                        type="button"
                        onClick={() => onUpdateTask(task.id, { excluded: false })}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-navy-800 bg-navy-50 hover:bg-navy-100 rounded-md transition-colors cursor-pointer whitespace-nowrap min-h-[36px]"
                      >
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        Restore
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => startEditing(task)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-navy-800 hover:bg-slate-100 rounded-md transition-colors cursor-pointer whitespace-nowrap min-h-[36px]"
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        Edit
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        if (editingId === task.id) cancelEditing();
                        onRemoveTask(task.id);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 rounded-md transition-colors cursor-pointer whitespace-nowrap min-h-[36px]"
                      aria-label={`Remove ${task.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      Remove
                    </button>
                  </div>
                </div>

                {/* Passed deadline prompt */}
                {passed && !task.excluded && (
                  <div
                    role="alert"
                    className="mt-3 ml-6 p-3.5 bg-amber-50 border border-amber-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-2.5 text-xs text-amber-900">
                      <AlertTriangle
                        className="w-4 h-4 text-amber-700 shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span>
                        Deadline ({formatShortDate(task.deadlineDate)}) has already passed before the
                        planning start date. Exclude this task or update its deadline.
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onUpdateTask(task.id, { excluded: true })}
                        className="px-3 py-1.5 text-xs font-medium text-amber-900 bg-white border border-amber-300 hover:bg-amber-100 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Exclude Task
                      </button>
                      <button
                        type="button"
                        onClick={() => startEditing(task)}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-navy-800 hover:bg-navy-900 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Update Deadline
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
