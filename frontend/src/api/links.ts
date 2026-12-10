import type { CreateLinkRequest, CreateLinkResponse } from '../types/link';
import { apiFetch } from './client';

export function createLink(input: CreateLinkRequest): Promise<CreateLinkResponse> {
  return apiFetch<CreateLinkResponse>('/api/links', { method: 'POST', body: input });
}

export async function deleteLink(code: string, managementToken: string): Promise<void> {
  await apiFetch<void>(`/api/links/${encodeURIComponent(code)}`, {
    method: 'DELETE',
    managementToken,
  });
}
