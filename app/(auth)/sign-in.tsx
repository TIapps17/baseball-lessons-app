import AsyncStorage from "@react-native-async-storage/async-storage";
import { Link, router } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { supabase } from "../../lib/supabase";

const REMEMBER_EMAIL_KEY = "auth.rememberEmail";
const SAVED_EMAIL_KEY = "auth.savedEmail";

export default function SignIn() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberEmail, setRememberEmail] = useState(true);

  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const rememberRaw = await AsyncStorage.getItem(REMEMBER_EMAIL_KEY);
        const remember = rememberRaw === null ? true : rememberRaw === "true";
        setRememberEmail(remember);

        if (remember) {
          const savedEmail = await AsyncStorage.getItem(SAVED_EMAIL_KEY);
          if (savedEmail) setEmail(savedEmail);
        }
      } catch {}
    })();
  }, []);

  async function toggleRememberEmail() {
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
  }

  async function signIn() {
    setError("");

    const e = email.trim().toLowerCase();
    if (!e || !password) {
      setError("Enter your email and password.");
      return;
    }

    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({
      email: e,
      password,
    });
    setLoading(false);

    if (error) {
      setError(error.message);
      setPassword(""); // ✅ clear password on failure
      return;
    }

    if (rememberEmail) {
      try {
        await AsyncStorage.setItem(SAVED_EMAIL_KEY, e);
        await AsyncStorage.setItem(REMEMBER_EMAIL_KEY, "true");
      } catch {}
    }

    setPassword(""); // ✅ clear password on success
    router.replace("/(tabs)");
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={styles.container}>
        <Text style={styles.title}>Baseball Lessons</Text>

        <TextInput
          placeholder="Email"
          style={styles.input}
          value={email}
          onChangeText={(t) => setEmail(t)}
          autoCapitalize="none"
          keyboardType="email-address"
        />

        <TextInput
          placeholder="Password"
          style={styles.input}
          secureTextEntry
          value={password}
          onChangeText={setPassword}
        />

        <Pressable onPress={toggleRememberEmail} style={styles.rememberRow}>
          <View style={[styles.checkbox, rememberEmail ? styles.checkboxOn : null]}>
            {rememberEmail ? <Text style={styles.checkmark}>✓</Text> : null}
          </View>
          <Text style={styles.rememberText}>Remember email</Text>
        </Pressable>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Pressable
          style={[styles.btn, loading ? { opacity: 0.7 } : null]}
          onPress={signIn}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator />
          ) : (
            <Text style={styles.btnText}>Sign In</Text>
          )}
        </Pressable>

        <Link href="/(auth)/sign-up" style={styles.link}>
          Create an account
        </Link>

        <Link href="/(auth)/forgot-password" style={styles.link}>
          Forgot password?
        </Link>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: "center", padding: 20, gap: 12 },
  title: {
    fontSize: 28,
    textAlign: "center",
    fontWeight: "700",
    marginBottom: 8,
  },
  input: { borderWidth: 1, padding: 12, borderRadius: 10 },

  rememberRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 6,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  checkboxOn: {},
  checkmark: { fontSize: 16, fontWeight: "900" },
  rememberText: { fontWeight: "600" },

  error: { color: "red", textAlign: "center" },
  btn: {
    backgroundColor: "#B22234",
    padding: 14,
    borderRadius: 12,
    alignItems: "center",
    marginTop: 4,
  },
  btnText: { color: "white", fontWeight: "800" },
  link: { marginTop: 10, textAlign: "center" },
});


