import { useCallback, useState } from "react";
import {
  signInWithPassword,
  signUpWithPassword,
  upsertClientProfile,
} from "../../services/auth/authService";

type UseSignUpScreenArgs = {
  onSignedUp: () => void;
};

export type UseSignUpScreenResult = {
  data: {
    email: string;
    password: string;
  };
  loading: boolean;
  error: string;
  refresh: () => Promise<void>;
  actions: {
    setEmail: (email: string) => void;
    setPassword: (password: string) => void;
    signUp: () => Promise<void>;
  };
};

export function useSignUpScreen({ onSignedUp }: UseSignUpScreenArgs): UseSignUpScreenResult {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setError("");
  }, []);

  const signUp = useCallback(async () => {
    setError("");
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanEmail || !password) {
      setError("Enter email and password.");
      return;
    }

    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    setLoading(true);
    try {
      const signUpData = await signUpWithPassword(cleanEmail, password);

      let userId = signUpData.user?.id ?? null;
      try {
        const signInData = await signInWithPassword(cleanEmail, password);
        userId = signInData.user?.id ?? userId;
      } catch {
        setError("Account created. Confirm your email and then sign in.");
        return;
      }

      if (!userId) {
        setError("Signed in but no user id returned.");
        return;
      }

      await upsertClientProfile(userId, cleanEmail);
      setPassword("");
      onSignedUp();
    } catch (e: any) {
      setError(e?.message ?? String(e));
    } finally {
      setLoading(false);
    }
  }, [email, onSignedUp, password]);

  return {
    data: {
      email,
      password,
    },
    loading,
    error,
    refresh,
    actions: {
      setEmail,
      setPassword,
      signUp,
    },
  };
}
