import { useFocusEffect, router } from "expo-router";
import { useCallback, useState } from "react";
import { Alert } from "react-native";
import { signOut } from "../../services/auth/authService";
import { fetchProfileEmailEnsuringProfileRow } from "../../services/profile/profileService";

type ProfileData = {
  email: string | null;
};

type ProfileActions = {
  signOut: () => Promise<void>;
};

export type UseProfileScreenResult = {
  data: ProfileData;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  actions: ProfileActions;
};

export function useProfileScreen(): UseProfileScreenResult {
  const [email, setEmail] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setError(null);
      const result = await fetchProfileEmailEnsuringProfileRow();
      setEmail(result.email);
    } catch (e: any) {
      const message = e?.message ?? String(e);
      setError(message);
      Alert.alert("Profile load failed", message);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const onSignOut = useCallback(async () => {
    try {
      setSigningOut(true);
      setError(null);
      await signOut();
      router.replace("/(auth)/sign-in");
    } catch (e: any) {
      const message = e?.message ?? String(e);
      setError(message);
      Alert.alert("Sign out failed", message);
    } finally {
      setSigningOut(false);
    }
  }, []);

  return {
    data: { email },
    loading: signingOut,
    error,
    refresh,
    actions: {
      signOut: onSignOut,
    },
  };
}
