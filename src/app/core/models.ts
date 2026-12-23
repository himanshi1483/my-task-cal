export type TaskKind = 'task' | 'idea';
export type TaskStatus = 'todo' | 'done' | 'archived';
export type RepeatFreq = 'daily' | 'weekly' | 'monthly' | 'yearly';
export type ListColor = 'work' | 'home' | 'health' | 'personal';

/** Row in mytasks.lists */
export interface TaskList {
  id: string;
  user_id: string;
  name: string;
  color: ListColor | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

/** Row in mytasks.tasks */
export interface Task {
  id: string;
  user_id: string;
  list_id: string | null;
  kind: TaskKind;
  title: string;
  notes: string | null;
  status: TaskStatus;
  priority: 0 | 1 | 2 | 3;
  start_at: string | null;
  end_at: string | null;
  all_day: boolean;
  timezone: string;
  repeat_freq: RepeatFreq | null;
  repeat_interval: number;
  repeat_until: string | null;
  /** Daily repeats only on these days (0 = Sunday … 6 = Saturday); null = every day */
  repeat_days: number[] | null;
  remind_minutes_before: number[];
  /** Show a "N days to …" countdown card on Today */
  countdown: boolean;
  completed_at: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

/** Row in mytasks.task_occurrences (completion / move of one occurrence of a recurring task) */
export interface TaskOccurrence {
  task_id: string;
  user_id: string;
  original_start: string;
  status: TaskStatus;
  start_at: string | null;
  end_at: string | null;
  updated_at: string;
}

/** What the UI renders: one concrete task on one day (a one-off task, or one occurrence of a recurring one). */
export interface TaskInstance {
  task: Task;
  /** ISO start of this occurrence (null for unscheduled) */
  start: string | null;
  end: string | null;
  /** original_start key for recurring occurrences, null for one-off tasks */
  occurrenceKey: string | null;
  done: boolean;
  /** Set when the task spans several calendar days (trip, visit): which day this is, of how many */
  span?: { day: number; of: number };
}

export type NewTask = Pick<Task, 'title'> & Partial<Omit<Task, 'id' | 'user_id' | 'created_at' | 'updated_at'>>;
