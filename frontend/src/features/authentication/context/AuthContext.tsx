'use client';

import React, { createContext, useContext, useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { User } from '@/features/authentication/types/auth.types';
import { bffFetch, resolveBffUrl } from '@/lib/api/bff-client';
import { BFF_ENDPOINTS, APP_ROUTES } from '@/config/endpoints';

interface AuthContextValue {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isError: boolean;
  setUser: (user: User | null) => void;
  refreshSession: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();

  const { data: user, isLoading, isError } = useQuery<User | null>({
    queryKey: ['auth', 'me'],
    queryFn: async ({ signal }) => {
      const res = await bffFetch<{ user: User | null }>(BFF_ENDPOINTS.AUTH.ME, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
      });
      if (res.status === 401) return null;
      if (!res.ok || !res.data) throw new Error('Unable to load your session.');
      return res.data.user;
    },
    staleTime: 5 * 60 * 1000,
    retry: false,
    networkMode: 'always',
  });

  const setUser = useCallback(
    (newUser: User | null) => {
      const prevUser = queryClient.getQueryData<User | null>(['auth', 'me']);
      if (prevUser?.id !== newUser?.id) {
        queryClient.removeQueries({
          predicate: (query) => query.queryKey[0] !== 'auth',
        });
      }
      queryClient.setQueryData(['auth', 'me'], newUser);
    },
    [queryClient]
  );

  const refreshSession = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ['auth', 'me'] });
  }, [queryClient]);

  const logout = useCallback(async () => {
    await queryClient.cancelQueries();
    await bffFetch(BFF_ENDPOINTS.AUTH.LOGOUT, { method: 'POST', body: '{}' });
    window.location.replace(resolveBffUrl(APP_ROUTES.LOGIN));
  }, [queryClient]);

  return (
    <AuthContext.Provider
      value={{
        user: user ?? null,
        isAuthenticated: !!user,
        isLoading,
        isError,
        setUser,
        refreshSession,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
