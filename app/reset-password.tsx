import * as Linking from "expo-linking";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { supabase } from "../lib/supabase";

function parseTokensFromUrl(url: string) {
  const hash = url.split("#")[1] ?? "";
  const params = new URLSearchParams(hash);

  const accessToken = params.get("access_token");
  const refreshToken = params.get("refresh_token");

  if (!accessToken || !refreshToken) return null;
  return { accessToken, refreshToken };
}

export default function ResetPasswordScreen() {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [sessionReady, setSessionReady] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let mounted = true;

    async function initRecoverySession() {
      const initialUrl = await Linking.getInitialURL();
      if (initialUrl) {
        const tokens = parseTokensFromUrl(initialUrl);
        if (tokens) {
          await supabase.auth.setSession({
            access_token: tokens.accessToken,
            refresh_token: tokens.refreshToken,
          });
        }
      }

      if (mounted) setSessionReady(true);
    }

    void initRecoverySession();

    const sub = Linking.addEventListener("url", async ({ url }) => {
      const tokens = parseTokensFromUrl(url);
      if (!tokens) return;

      await supabase.auth.setSession({
        access_token: tokens.accessToken,
        refresh_token: tokens.refreshToken,
      });
    });

    return () => {
      mounted = false;
      sub.remove();
    };
  }, []);

  async function onSavePassword() {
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
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        Alert.alert("Reset failed", error.message);
        return;
      }

      Alert.alert("Password updated", "You can now sign in with your new password.", [
        {
          text: "OK",
          onPress: () => router.replace("/(auth)/sign-in"),
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Set New Password</Text>
      {!sessionReady ? (
        <ActivityIndicator />
      ) : (
        <>
          <TextInput
            placeholder="New password"
            style={styles.input}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
          />
          <TextInput
            placeholder="Confirm password"
            style={styles.input}
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            secureTextEntry
          />
          <Pressable
            onPress={onSavePassword}
            disabled={loading}
            style={[styles.btn, loading ? styles.disabled : null]}
          >
            {loading ? <ActivityIndicator color="white" /> : <Text style={styles.btnText}>Save Password</Text>}
          </Pressable>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: "center", padding: 20, gap: 12 },
  title: { fontSize: 28, textAlign: "center", fontWeight: "700", marginBottom: 8 },
  input: { borderWidth: 1, padding: 12, borderRadius: 10 },
  btn: {
    backgroundColor: "#0B3D91",
    padding: 14,
    borderRadius: 12,
    alignItems: "center",
  },
  btnText: { color: "white", fontWeight: "800" },
  disabled: { opacity: 0.7 },
});
