import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useState } from "react";
import { signInWithPassword } from "../../services/auth/authService";

const REMEMBER_EMAIL_KEY = "auth.rememberEmail";
const SAVED_EMAIL_KEY = "auth.savedEmail";

type UseSignInScreenArgs = {
  onSignedIn: () => void;
};

export type UseSignInScreenResult = {
  data: {
    email: string;
    password: string;
    rememberEmail: boolean;
  };
  loading: boolean;
  error: string;
  refresh: () => Promise<void>;
  actions: {
    setEmail: (email: string) => void;
    setPassword: (password: string) => void;
    toggleRememberEmail: () => Promise<void>;
    signIn: () => Promise<void>;
  };
};

export function useSignInScreen({ onSignedIn }: UseSignInScreenArgs): UseSignInScreenResult {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberEmail, setRememberEmail] = useState(true);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const rememberRaw = await AsyncStorage.getItem(REMEMBER_EMAIL_KEY);
      const remember = rememberRaw === null ? true : rememberRaw === "true";
      setRememberEmail(remember);

      if (remember) {
        const savedEmail = await AsyncStorage.getItem(SAVED_EMAIL_KEY);
        if (savedEmail) setEmail(savedEmail);
      }
    } catch {}
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const toggleRememberEmail = useCallback(async () => {
    const next = !rememberEmail;
    setRememberEmail(next);

    try {
      await AsyncStorage.setItem(REMEMBER_EMAIL_KEY, String(next));
      if (!next) {
        await AsyncStorage.removeItem(SAVED_EMAIL_KEY);
      } else {
        const e = email.trim().toLowerCase();
        if (e) await AsyncStorage.setItem(SAVED_EMAIL_KEY, e);
      }
    } catch {}
  }, [email, rememberEmail]);

  const signIn = useCallback(async () => {
    setError("");

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      setError("Enter your email and password.");
      return;
    }

    setLoading(true);
    try {
      await signInWithPassword(cleanEmail, password);

      if (rememberEmail) {
        try {
          await AsyncStorage.setItem(SAVED_EMAIL_KEY, cleanEmail);
          await AsyncStorage.setItem(REMEMBER_EMAIL_KEY, "true");
        } catch {}
      }

      setPassword("");
      onSignedIn();
    } catch (e: any) {
      setError(e?.message ?? String(e));
      setPassword("");
    } finally {
      setLoading(false);
    }
  }, [email, onSignedIn, password, rememberEmail]);

  return {
    data: {
      email,
      password,
      rememberEmail,
    },
    loading,
    error,
    refresh,
    actions: {
      setEmail,
      setPassword,
      toggleRememberEmail,
      signIn,
    },
  };
}
