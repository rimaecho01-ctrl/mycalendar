import { request } from './client.ts';
import type {
  Category,
  CategoryDeletionImpact,
  CategoryWriteInput,
  Id,
  ListResponse,
} from './types.ts';

export const listCategories = () => request<ListResponse<Category>>('/categories');
export const createCategory = (input: CategoryWriteInput) =>
  request<Category>('/categories', { method: 'POST', body: input });
export const renameCategory = (id: Id, input: CategoryWriteInput) =>
  request<Category>(`/categories/${id}`, { method: 'PATCH', body: input });
export const deleteCategory = (id: Id) => request<void>(`/categories/${id}`, { method: 'DELETE' });
export const getCategoryDeletionImpact = (id: Id) =>
  request<CategoryDeletionImpact>(`/categories/${id}/deletion-impact`);
