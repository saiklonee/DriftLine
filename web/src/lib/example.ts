import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { createExample } from './api';
import { queryKeys } from './queries';

/** Makes the example workspace and opens its chat, because that is where a delay is found. */
export function useExample(onDone?: () => void) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createExample,
    onSuccess: async ({ slug }) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.workspaces });
      await navigate(`/w/${slug}/p/online-shop/chat`);
      onDone?.();
    },
  });
}
