import { useCallback, useEffect, useState } from "react";
import {
  getAuthSession,
  subscribeToAuthState,
} from "../../services/auth/authService";

type AuthSessionData = {
  ready: boolean;
  signedIn: boolean;
};

export type UseAuthSessionStateResult = {
  data: AuthSessionData;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  actions: Record<string, never>;
};

export function useAuthSessionState(): UseAuthSessionStateResult {
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setError(null);
      const session = await getAuthSession();
      setSignedIn(!!session);
      setReady(true);
    } catch (e: any) {
      setError(e?.message ?? String(e));
      setReady(true);
    }
  }, []);

  useEffect(() => {
    let mounted = true;

    void refresh();

    const unsubscribe = subscribeToAuthState((_event, session) => {
      if (!mounted) return;
      setSignedIn(!!session);
      setReady(true);
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [refresh]);

  return {
    data: {
      ready,
      signedIn,
    },
    loading: !ready,
    error,
    refresh,
    actions: {},
  };
}
