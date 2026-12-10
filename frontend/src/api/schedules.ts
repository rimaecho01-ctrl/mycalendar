import { request } from './client.ts';
import type {
  Id,
  ListOccurrencesParams,
  ListResponse,
  ListSchedulesParams,
  Occurrence,
  Schedule,
  ScheduleCreateInput,
  ScheduleMoveInput,
  SchedulePage,
  ScheduleUpdateInput,
} from './types.ts';

export const listSchedules = (params: ListSchedulesParams = {}) =>
  request<SchedulePage>('/schedules', { query: { ...params } });
export const createSchedule = (input: ScheduleCreateInput) =>
  request<Schedule>('/schedules', { method: 'POST', body: input });
export const getSchedule = (id: Id) => request<Schedule>(`/schedules/${id}`);
export const updateSchedule = (id: Id, input: ScheduleUpdateInput) =>
  request<Schedule>(`/schedules/${id}`, { method: 'PATCH', body: input });
export const deleteSchedule = (id: Id) => request<void>(`/schedules/${id}`, { method: 'DELETE' });
export const moveSchedule = (id: Id, input: ScheduleMoveInput) =>
  request<Schedule>(`/schedules/${id}/move`, { method: 'POST', body: input });
export const listOccurrences = (params: ListOccurrencesParams) =>
  request<ListResponse<Occurrence>>('/occurrences', { query: { ...params } });
