import { request } from './client.ts';
import type {
  CreateShareRequestInput,
  Id,
  ListResponse,
  ListShareRequestsParams,
  ShareRequest,
  SharedCategoriesInput,
} from './types.ts';

const post = (id: Id, action: string) =>
  request<ShareRequest>(`/share-requests/${id}/${action}`, { method: 'POST' });

export const listShareRequests = ({ role, status }: ListShareRequestsParams) =>
  request<ListResponse<ShareRequest>>('/share-requests', { query: { role, status } });
export const createShareRequest = (input: CreateShareRequestInput) =>
  request<ShareRequest>('/share-requests', { method: 'POST', body: input });
export const approveShareRequest = (id: Id, input: SharedCategoriesInput) =>
  request<ShareRequest>(`/share-requests/${id}/approve`, { method: 'POST', body: input });
export const rejectShareRequest = (id: Id) => post(id, 'reject');
export const cancelShareRequest = (id: Id) => post(id, 'cancel');
export const stopShareRequest = (id: Id) => post(id, 'stop');
export const unsubscribeShareRequest = (id: Id) => post(id, 'unsubscribe');
export const replaceSharedCategories = (id: Id, input: SharedCategoriesInput) =>
  request<ShareRequest>(`/share-requests/${id}/shared-categories`, { method: 'PUT', body: input });
