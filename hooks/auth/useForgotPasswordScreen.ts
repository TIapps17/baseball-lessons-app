import * as Linking from "expo-linking";
import { useCallback, useState } from "react";
import { resetPasswordForEmail } from "../../services/auth/authService";

export type UseForgotPasswordScreenResult = {
  data: {
    email: string;
    success: string;
  };
  loading: boolean;
  error: string;
  refresh: () => Promise<void>;
  actions: {
    setEmail: (email: string) => void;
    submit: () => Promise<void>;
  };
};

export function useForgotPasswordScreen(): UseForgotPasswordScreenResult {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const refresh = useCallback(async () => {
    setError("");
    setSuccess("");
  }, []);

  const submit = useCallback(async () => {
    setError("");
    setSuccess("");

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      setError("Enter your email.");
      return;
    }

    setLoading(true);
    try {
      const redirectTo = Linking.createURL("reset-password");
      await resetPasswordForEmail(cleanEmail, redirectTo);
      setSuccess("Password reset email sent. Check your inbox.");
    } catch (e: any) {
      setError(e?.message ?? String(e));
    } finally {
      setLoading(false);
    }
  }, [email]);

  return {
    data: {
      email,
      success,
    },
    loading,
    error,
    refresh,
    actions: {
      setEmail,
      submit,
    },
  };
}
