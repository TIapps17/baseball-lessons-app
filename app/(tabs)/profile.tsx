import { useFocusEffect, router } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { supabase } from "../../lib/supabase";

export default function ProfileScreen() {
  const [email, setEmail] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  const loadProfile = useCallback(async () => {
    try {
      const { data: userData } = await supabase.auth.getUser();
      const user = userData.user;

      setEmail(user?.email ?? null);
      if (!user?.id) return;

      // Ensure profile exists for future role/account metadata usage.
      const { error: upsertError } = await supabase.from("profiles").upsert({
        id: user.id,
        email: user.email ?? "",
        role: "client",
      });
      if (upsertError) {
        Alert.alert("Profile load failed", upsertError.message);
      }
    } catch (e: any) {
      Alert.alert("Profile load failed", e?.message ?? String(e));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadProfile();
    }, [loadProfile]),
  );

  const onSignOut = async () => {
    try {
      setSigningOut(true);

      const { error } = await supabase.auth.signOut();
      if (error) {
        Alert.alert("Sign out failed", error.message);
        return;
      }

      router.replace("/(auth)/sign-in");
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Profile</Text>

      <View style={styles.card}>
        <Text style={styles.label}>Signed in as</Text>
        <Text>{email ?? "Unknown"}</Text>
      </View>

      <Pressable
        onPress={onSignOut}
        disabled={signingOut}
        style={[styles.signOutBtn, signingOut ? styles.disabled : null]}
      >
        {signingOut ? <ActivityIndicator /> : <Text style={styles.signOutText}>Sign Out</Text>}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  title: { fontSize: 22, fontWeight: "800", marginBottom: 12 },
  card: {
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 12,
  },
  label: { fontWeight: "700", marginBottom: 6 },
  signOutBtn: {
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 6,
  },
  signOutText: { fontWeight: "900" },
  disabled: { opacity: 0.6 },
});
