import { QueryClient, type Query } from '@tanstack/react-query';
import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister';
import { ApiError } from './api/client.ts';

export const CACHE_MAX_AGE = 1000 * 60 * 60 * 24 * 30; // keep the offline copy for 30 days

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Never garbage-collect: there are only two queries (wallet, people), and they must survive until the saved copy
      // is restored. (A finite value above ~24.8 days overflows setTimeout and fires at once.)
      gcTime: Infinity,
      // Show the saved copy immediately (also offline) and refresh in the background.
      networkMode: 'offlineFirst',
      retry: (count, err) => !(err instanceof ApiError && ['unauthorized', 'forbidden', 'invalid'].includes(err.code)) && count < 2,
    },
    mutations: {
      // Fail right away when offline instead of silently waiting.
      networkMode: 'always',
      retry: false,
    },
  },
});

/** The wallet is saved on the device so codes can be shown in the shop without signal. */
export const persister = createSyncStoragePersister({ storage: window.localStorage, key: 'shovarim.cache.v1' });

export const persistOptions = {
  persister,
  maxAge: CACHE_MAX_AGE,
  dehydrateOptions: {
    // Keep the last good copy even when a refresh failed (e.g. weak Wi-Fi in a shop); by default
    // only successful queries are saved, which would wipe the offline copy.
    shouldDehydrateQuery: (q: Query) => q.state.data !== undefined,
  },
};
