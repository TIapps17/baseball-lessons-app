import * as Linking from "expo-linking";
import { useCallback, useEffect, useState } from "react";
import { Alert } from "react-native";
import {
  setRecoverySession,
  updateUserPassword,
} from "../../services/auth/authService";

type UseResetPasswordScreenArgs = {
  onPasswordSaved: () => void;
};

function parseTokensFromUrl(url: string) {
  const hash = url.split("#")[1] ?? "";
  const params = new URLSearchParams(hash);

  const accessToken = params.get("access_token");
  const refreshToken = params.get("refresh_token");

  if (!accessToken || !refreshToken) return null;
  return { accessToken, refreshToken };
}

export type UseResetPasswordScreenResult = {
  data: {
    password: string;
    confirmPassword: string;
    sessionReady: boolean;
  };
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  actions: {
    setPassword: (password: string) => void;
    setConfirmPassword: (password: string) => void;
    savePassword: () => Promise<void>;
  };
};

export function useResetPasswordScreen({
  onPasswordSaved,
}: UseResetPasswordScreenArgs): UseResetPasswordScreenResult {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [sessionReady, setSessionReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setError(null);
    const initialUrl = await Linking.getInitialURL();
    if (initialUrl) {
      const tokens = parseTokensFromUrl(initialUrl);
      if (tokens) {
        await setRecoverySession(tokens.accessToken, tokens.refreshToken);
      }
    }
    setSessionReady(true);
  }, []);

  useEffect(() => {
    let mounted = true;

    const initialize = async () => {
      try {
        await refresh();
      } catch (e: any) {
        setError(e?.message ?? String(e));
      } finally {
        if (mounted) setSessionReady(true);
      }
    };

    void initialize();

    const sub = Linking.addEventListener("url", async ({ url }) => {
      const tokens = parseTokensFromUrl(url);
      if (!tokens) return;
      try {
        await setRecoverySession(tokens.accessToken, tokens.refreshToken);
      } catch (e: any) {
        setError(e?.message ?? String(e));
      }
    });

    return () => {
      mounted = false;
      sub.remove();
    };
  }, [refresh]);

  const savePassword = useCallback(async () => {
    if (password.length < 8) {
      Alert.alert("Password too short", "Use at least 8 characters.");
      return;
    }

    if (password !== confirmPassword) {
      Alert.alert("Mismatch", "Passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      setError(null);
      await updateUserPassword(password);
      Alert.alert("Password updated", "You can now sign in with your new password.", [
        {
          text: "OK",
          onPress: onPasswordSaved,
        },
      ]);
    } catch (e: any) {
      const message = e?.message ?? String(e);
      setError(message);
      Alert.alert("Reset failed", message);
    } finally {
      setLoading(false);
    }
  }, [confirmPassword, onPasswordSaved, password]);

  return {
    data: {
      password,
      confirmPassword,
      sessionReady,
    },
    loading,
    error,
    refresh,
    actions: {
      setPassword,
      setConfirmPassword,
      savePassword,
    },
  };
}
