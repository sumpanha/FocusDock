import React, { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  Circle,
  Clock,
  Edit3,
  GripVertical,
  Plus,
  Target,
  Trash2,
  X,
} from "lucide-react";
import type { Task } from "../types";

interface TaskQueueProps {
  tasks: Task[];
  activeTaskId: number | null;
  onSelectActiveTask: (taskId: number | null) => void;
  onAddTask: (title: string) => Promise<void>;
  onUpdateTask: (id: number, updates: { title?: string; completed?: boolean }) => Promise<void>;
  onDeleteTask: (id: number) => Promise<void>;
  onReorderTasks: (orderedIds: number[]) => Promise<void>;
}

function formatFocusedTime(seconds: number): string {
  if (seconds <= 0) return "";
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
}

export const TaskQueue: React.FC<TaskQueueProps> = ({
  tasks,
  activeTaskId,
  onSelectActiveTask,
  onAddTask,
  onUpdateTask,
  onDeleteTask,
  onReorderTasks,
}) => {
  const [newTitle, setNewTitle] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
  const [draggedId, setDraggedId] = useState<number | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const completedCount = tasks.filter((t) => t.completed).length;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newTitle.trim();
    if (!trimmed || isSubmitting) return;
    setIsSubmitting(true);
    try {
      await onAddTask(trimmed);
      setNewTitle("");
    } finally {
      setIsSubmitting(false);
    }
  };

  const startEdit = (task: Task) => {
    setEditingId(task.id);
    setEditingTitle(task.title);
  };

  const commitEdit = async (id: number) => {
    const trimmed = editingTitle.trim();
    if (!trimmed) {
      setEditingId(null);
      return;
    }
    await onUpdateTask(id, { title: trimmed });
    setEditingId(null);
  };

  const moveTask = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= tasks.length) return;
    const ids = tasks.map((t) => t.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(targetIdx, 0, moved);
    await onReorderTasks(ids);
  };

  const handleDropOnTask = async (targetId: number) => {
    if (draggedId === null || draggedId === targetId) return;
    const ids = tasks.map((t) => t.id);
    const fromIdx = ids.indexOf(draggedId);
    const toIdx = ids.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    const [moved] = ids.splice(fromIdx, 1);
    ids.splice(toIdx, 0, moved);
    setDraggedId(null);
    await onReorderTasks(ids);
  };

  return (
    <section className="flex h-full min-h-[420px] flex-col rounded-2xl border border-slate-200/80 bg-white/80 p-5 shadow-sm backdrop-blur dark:border-midnight-700/70 dark:bg-midnight-900/80">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Daily Task Queue
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Select one active task to log completed focus sessions automatically.
          </p>
        </div>
        <span className="rounded-full bg-slate-100 px-2.5 py-1 font-mono text-xs font-medium text-slate-600 dark:bg-midnight-800 dark:text-slate-300">
          {completedCount}/{tasks.length}
        </span>
      </div>

      {/* Add new task form */}
      <form onSubmit={handleSubmit} className="mt-4 flex gap-2">
        <input
          type="text"
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          placeholder="Add a task for today..."
          className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-focus-teal focus:bg-white focus:outline-none dark:border-midnight-700 dark:bg-midnight-950/70 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-focus-teal dark:focus:bg-midnight-950"
        />
        <button
          type="submit"
          disabled={!newTitle.trim() || isSubmitting}
          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-sm font-medium text-white transition hover:bg-slate-800 disabled:opacity-40 dark:bg-focus-blue dark:text-white dark:hover:brightness-110"
        >
          <Plus className="h-4 w-4" />
          Add
        </button>
      </form>

      {/* Task list */}
      <div className="mt-4 flex-1 space-y-2 overflow-y-auto pr-1">
        {tasks.length === 0 ? (
          <div className="flex h-48 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 px-4 text-center dark:border-midnight-700">
            <Target className="h-8 w-8 text-slate-300 dark:text-midnight-700" />
            <p className="mt-2 text-sm font-medium text-slate-600 dark:text-slate-300">
              Your focus queue is clear
            </p>
            <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
              Add 1–3 meaningful tasks above and pick one to lock in.
            </p>
          </div>
        ) : (
          tasks.map((task, idx) => {
            const isActive = task.id === activeTaskId;
            const isEditing = editingId === task.id;
            const loggedLabel = formatFocusedTime(task.focusedSeconds);

            return (
              <div
                key={task.id}
                draggable={!isEditing}
                onDragStart={() => setDraggedId(task.id)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => void handleDropOnTask(task.id)}
                className={`group flex items-center gap-2.5 rounded-xl border px-3 py-2.5 transition-all ${
                  isActive
                    ? "border-focus-teal/70 bg-teal-50/70 shadow-sm dark:border-focus-teal/60 dark:bg-midnight-800/90"
                    : "border-slate-200/70 bg-slate-50/60 hover:border-slate-300 dark:border-midnight-700/50 dark:bg-midnight-950/50 dark:hover:border-midnight-700"
                }`}
              >
                <GripVertical className="h-4 w-4 shrink-0 cursor-grab text-slate-300 opacity-60 group-hover:opacity-100 dark:text-slate-600" />

                <button
                  type="button"
                  onClick={() => void onUpdateTask(task.id, { completed: !task.completed })}
                  title={task.completed ? "Mark incomplete" : "Mark completed"}
                  className="shrink-0 text-slate-400 transition hover:text-focus-teal"
                >
                  {task.completed ? (
                    <CheckCircle2 className="h-5 w-5 text-focus-teal" />
                  ) : (
                    <Circle className="h-5 w-5" />
                  )}
                </button>

                {/* Task title or inline editor */}
                <div className="min-w-0 flex-1">
                  {isEditing ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        autoFocus
                        type="text"
                        value={editingTitle}
                        onChange={(e) => setEditingTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") void commitEdit(task.id);
                          if (e.key === "Escape") setEditingId(null);
                        }}
                        className="w-full rounded-md border border-focus-teal bg-white px-2 py-0.5 text-sm text-slate-900 focus:outline-none dark:bg-midnight-900 dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={() => void commitEdit(task.id)}
                        className="rounded p-1 text-teal-600 hover:bg-teal-500/10 dark:text-focus-teal"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="rounded p-1 text-slate-400 hover:bg-slate-200 dark:hover:bg-midnight-700"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div
                      onClick={() => onSelectActiveTask(isActive ? null : task.id)}
                      className="cursor-pointer"
                    >
                      <p
                        className={`truncate text-sm font-medium ${
                          task.completed
                            ? "text-slate-400 line-through dark:text-slate-500"
                            : "text-slate-800 dark:text-slate-100"
                        }`}
                      >
                        {task.title}
                      </p>
                      <div className="mt-0.5 flex items-center gap-2 text-[11px]">
                        {isActive && (
                          <span className="inline-flex items-center gap-1 font-semibold text-teal-600 dark:text-focus-teal">
                            <Target className="h-3 w-3" />
                            Active focus task
                          </span>
                        )}
                        {loggedLabel && (
                          <span className="inline-flex items-center gap-1 font-mono text-slate-500 dark:text-slate-400">
                            <Clock className="h-3 w-3" />
                            {loggedLabel} logged
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Action controls */}
                {!isEditing && (
                  <div className="flex shrink-0 items-center gap-0.5 opacity-80 transition group-hover:opacity-100">
                    <button
                      type="button"
                      onClick={() => onSelectActiveTask(isActive ? null : task.id)}
                      title={isActive ? "Deselect active task" : "Set as active focus task"}
                      className={`rounded-lg px-2 py-1 text-[11px] font-medium transition ${
                        isActive
                          ? "bg-focus-teal/20 text-teal-700 dark:text-focus-teal"
                          : "text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-midnight-700 dark:hover:text-white"
                      }`}
                    >
                      {isActive ? "Active" : "Focus"}
                    </button>
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => void moveTask(idx, -1)}
                      title="Move up"
                      className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 disabled:opacity-25 dark:hover:bg-midnight-700 dark:hover:text-slate-200"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === tasks.length - 1}
                      onClick={() => void moveTask(idx, 1)}
                      title="Move down"
                      className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 disabled:opacity-25 dark:hover:bg-midnight-700 dark:hover:text-slate-200"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => startEdit(task)}
                      title="Edit task"
                      className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-midnight-700 dark:hover:text-slate-200"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDeleteTask(task.id)}
                      title="Delete task"
                      className="rounded p-1 text-slate-400 hover:bg-rose-500/10 hover:text-rose-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
};
