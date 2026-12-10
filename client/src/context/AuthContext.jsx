import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AuthContext } from '@/context/auth-context';
import { api } from '@/lib/api';
import { authClient } from '@/lib/auth-client';

export function AuthProvider({ children }) {
  const {
    data: sessionData,
    isPending: isSessionPending,
    refetch,
  } = authClient.useSession();

  const [meState, setMeState] = useState(null);
  const [isFetchingMe, setIsFetchingMe] = useState(false);

  const refetchRef = useRef(refetch);
  useEffect(() => {
    refetchRef.current = refetch;
  }, [refetch]);

  const sessionUserId = sessionData?.user?.id ?? null;
  const hasSession = Boolean(sessionData?.user && sessionData?.session);

  const clearAuthState = useCallback(() => {
    setMeState(null);
  }, []);

  const refreshUser = useCallback(async () => {
    setIsFetchingMe(true);
    try {
      const data = await api.get('/me');
      setMeState({
        userId: data?.user?.id ?? null,
        user: data?.user ?? null,
        defaultSpace: data?.defaultSpace ?? null,
        unauthorized: false,
      });
      return data;
    } catch (error) {
      if (error?.status === 401) {
        setMeState({
          userId: sessionUserId,
          user: null,
          defaultSpace: null,
          unauthorized: true,
        });
        refetchRef.current?.();
        return null;
      }
      throw error;
    } finally {
      setIsFetchingMe(false);
    }
  }, [sessionUserId]);

  useEffect(() => {
    if (isSessionPending || !hasSession || !sessionUserId) {
      return;
    }

    let cancelled = false;

    api
      .get('/me')
      .then((data) => {
        if (!cancelled) {
          setMeState({
            userId: data?.user?.id ?? sessionUserId,
            user: data?.user ?? null,
            defaultSpace: data?.defaultSpace ?? null,
            unauthorized: false,
          });
        }
      })
      .catch((error) => {
        if (!cancelled) {
          if (error?.status === 401) {
            setMeState({
              userId: sessionUserId,
              user: null,
              defaultSpace: null,
              unauthorized: true,
            });
            refetchRef.current?.();
          } else {
            setMeState({
              userId: sessionUserId,
              user: null,
              defaultSpace: null,
              unauthorized: false,
            });
          }
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isSessionPending, hasSession, sessionUserId]);

  const activeMe =
    hasSession && sessionUserId && meState?.userId === sessionUserId
      ? meState
      : null;

  const isUnauthorized = Boolean(activeMe?.unauthorized);
  const isAuthenticated = hasSession && !isUnauthorized;

  const value = useMemo(
    () => ({
      user: isAuthenticated
        ? (activeMe?.user ?? sessionData?.user ?? null)
        : null,
      session: isAuthenticated ? (sessionData?.session ?? null) : null,
      defaultSpace: isAuthenticated ? (activeMe?.defaultSpace ?? null) : null,
      isLoading:
        isSessionPending ||
        isFetchingMe ||
        (hasSession && activeMe === null && sessionUserId !== null),
      isAuthenticated,
      refreshUser,
      clearAuthState,
    }),
    [
      isAuthenticated,
      activeMe,
      hasSession,
      sessionData,
      isSessionPending,
      isFetchingMe,
      sessionUserId,
      refreshUser,
      clearAuthState,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
