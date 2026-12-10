import { useMutation } from '@tanstack/react-query';
import { createLink } from '../api/links';

export function useCreateLink() {
  return useMutation({ mutationFn: createLink });
}
