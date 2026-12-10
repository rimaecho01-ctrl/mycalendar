import type { Frequency, Period, Recurrence } from './period.ts';

// 내 일정과 공유 일정이 같이 쓰는 행 타입·매핑. repo끼리 서로 호출하지 않고 이 파일만 공유한다(L-04).
export type SharedScheduleRow = Period & {
  id: number;
  ownerId: number;
  ownerEmail: string;
  ownerDisplayName: string;
  title: string;
  description: string | null;
  completed: boolean;
  recurrence: Recurrence | null;
  createdAt: Date;
  updatedAt: Date;
};

export type ScheduleRow = SharedScheduleRow & { categoryId: number; categoryName: string };

export type DbScheduleRow = {
  id: string;
  owner_id: string;
  owner_email: string;
  owner_display_name: string;
  title: string;
  description: string | null;
  start_date: string;
  start_time: string | null;
  end_date: string;
  end_time: string | null;
  completed: boolean;
  recurrence_frequency: Frequency | null;
  recurrence_until: string | null;
  created_at: Date;
  updated_at: Date;
};

// s = schedules, u = 소유자 users 별칭을 쓰는 쿼리에 붙인다
export const SCHEDULE_COLUMNS = `s.id, s.owner_id, u.email AS owner_email, u.display_name AS owner_display_name,
            s.title, s.description, s.start_date, s.start_time, s.end_date, s.end_time,
            s.completed, s.recurrence_frequency, s.recurrence_until, s.created_at, s.updated_at`;

export const mapSharedScheduleRow = (r: DbScheduleRow): SharedScheduleRow => ({
  id: Number(r.id),
  ownerId: Number(r.owner_id),
  ownerEmail: r.owner_email,
  ownerDisplayName: r.owner_display_name,
  title: r.title,
  description: r.description,
  startDate: r.start_date,
  startTime: r.start_time,
  endDate: r.end_date,
  endTime: r.end_time,
  completed: r.completed,
  // 평면 컬럼 -> 중첩(DB CHECK: until은 frequency가 있어야 존재)
  recurrence: r.recurrence_frequency && {
    frequency: r.recurrence_frequency,
    until: r.recurrence_until,
  },
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});
