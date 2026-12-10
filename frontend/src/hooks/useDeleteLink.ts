import { useMutation } from '@tanstack/react-query';
import { deleteLink } from '../api/links';

export function useDeleteLink() {
  return useMutation({
    mutationFn: ({ code, managementToken }: { code: string; managementToken: string }) =>
      deleteLink(code, managementToken),
  });
}
