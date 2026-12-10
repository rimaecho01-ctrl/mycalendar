export type Id = number;
export type LocalDate = string;
export type LocalTime = string;
export type KstDateTime = string;

export interface ListResponse<T> {
  items: T[];
}
export interface PageInfo {
  limit: number;
  offset: number;
  totalCount: number;
}

// 인증
export interface UserSummary {
  id: Id;
  email: string;
  displayName: string;
}
export interface AuthResult {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  user: UserSummary;
}
export interface SignUpInput {
  email: string;
  password: string;
  displayName: string;
}
export interface LogInInput {
  email: string;
  password: string;
}

// 카테고리
export interface Category {
  id: Id;
  name: string;
  isDefault: boolean;
  sharedCount: number;
  createdAt: KstDateTime;
  updatedAt: KstDateTime;
}
export interface CategoryWriteInput {
  name: string;
}
export interface ShareImpact {
  shareRequestId: Id;
  requesterId: Id;
  requester: UserSummary;
}
export interface CategoryDeletionImpact {
  categoryId: Id;
  movedScheduleCount: number;
  autoStoppedShareRequests: ShareImpact[];
  narrowedShareRequests: ShareImpact[];
  newlyExposedShareRequests: ShareImpact[];
}

// 일정
export type ProgressStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'DONE' | 'OVERDUE';
export type RecurrenceFrequency = 'YEARLY' | 'MONTHLY' | 'WEEKLY' | 'DAILY';
export interface Recurrence {
  frequency: RecurrenceFrequency;
  until: LocalDate | null;
}
export interface Schedule {
  id: Id;
  ownerId: Id;
  owner: UserSummary;
  isReadOnly: boolean;
  categoryId: Id | null;
  categoryName: string | null;
  title: string;
  description: string | null;
  startDate: LocalDate;
  startTime: LocalTime | null;
  endDate: LocalDate;
  endTime: LocalTime | null;
  completed: boolean;
  progressStatus: ProgressStatus;
  recurrence: Recurrence | null;
  createdAt: KstDateTime;
  updatedAt: KstDateTime;
}
export interface SchedulePage {
  items: Schedule[];
  page: PageInfo;
}
export interface Occurrence {
  startDate: LocalDate;
  startTime: LocalTime | null;
  endDate: LocalDate;
  endTime: LocalTime | null;
  schedule: Schedule;
}
export interface ScheduleCreateInput {
  title: string;
  description?: string | null;
  categoryId?: Id | null;
  startDate: LocalDate;
  startTime?: LocalTime | null;
  endDate: LocalDate;
  endTime?: LocalTime | null;
  completed?: boolean;
  recurrence?: Recurrence | null;
}
export type ScheduleUpdateInput = Partial<ScheduleCreateInput>;
export interface ScheduleMoveInput {
  occurrenceStartDate: LocalDate;
  targetStartDate: LocalDate;
  targetStartTime?: LocalTime;
}
export interface ListSchedulesParams {
  ownerIds?: Id[];
  categoryIds?: Id[];
  progressStatuses?: ProgressStatus[];
  rangeStart?: LocalDate;
  rangeEnd?: LocalDate;
  sort?: 'start' | 'end';
  direction?: 'asc' | 'desc';
  limit?: number;
  offset?: number;
}
export interface ListOccurrencesParams {
  rangeStart: LocalDate;
  rangeEnd: LocalDate;
  ownerIds?: Id[];
  categoryIds?: Id[];
}

// 공유 요청
export type ShareRequestStatus =
  'REQUESTED' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'STOPPED' | 'UNSUBSCRIBED';
export type ShareRequestRole = 'requester' | 'owner';
export interface ShareRequest {
  id: Id;
  requesterId: Id;
  requester: UserSummary;
  ownerId: Id;
  owner: UserSummary;
  reason: string;
  status: ShareRequestStatus;
  sharedCategoryIds: Id[] | null;
  requestedAt: KstDateTime;
  decidedAt: KstDateTime | null;
  endedAt: KstDateTime | null;
}
export interface ListShareRequestsParams {
  role: ShareRequestRole;
  status?: ShareRequestStatus[];
}
export interface CreateShareRequestInput {
  ownerEmail: string;
  reason: string;
}
export interface SharedCategoriesInput {
  sharedCategoryIds: Id[];
}
