import type { QueryClient } from '@tanstack/react-query';

/** Discard the previous account's data while keeping the shared auth observer. */
export async function resetSessionQueries(client: QueryClient) {
  await client.cancelQueries();
  client.removeQueries({ predicate: query => !(query.queryKey.length === 2 && query.queryKey[0] === 'auth' && query.queryKey[1] === 'me') });
}
