import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { supabase } from "../../lib/supabase";
import { Link, router } from "expo-router";

export default function SignUp() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function signUp() {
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
      const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
      });

      if (signUpError) {
        setError(signUpError.message);
        return;
      }

      const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      if (signInError) {
        setError(
          "Account created. Confirm your email and then sign in."
        );
        return;
      }

      const userId = signInData.user?.id ?? signUpData.user?.id;
      if (!userId) {
        setError("Signed in but no user id returned.");
        return;
      }

      const { error: upsertError } = await supabase.from("profiles").upsert({
        id: userId,
        email: cleanEmail,
        role: "client",
      });

      if (upsertError) {
        setError(upsertError.message);
        return;
      }

      setPassword("");
      router.replace("/");
    } finally {
      setLoading(false);
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Create Account</Text>

      <TextInput
        placeholder="Email"
        style={styles.input}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
      />

      <TextInput
        placeholder="Password"
        style={styles.input}
        secureTextEntry
        value={password}
        onChangeText={setPassword}
      />

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Pressable
        onPress={signUp}
        disabled={loading}
        style={[styles.btn, loading ? styles.disabled : null]}
      >
        {loading ? <ActivityIndicator color="white" /> : <Text style={styles.btnText}>Sign Up</Text>}
      </Pressable>

      <Link href="/(auth)/sign-in" style={styles.link}>
        Already have an account?
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: "center", padding: 20 },
  title: { fontSize: 28, marginBottom: 20, textAlign: "center" },
  input: { borderWidth: 1, marginBottom: 12, padding: 10, borderRadius: 8 },
  error: { color: "red", marginBottom: 12, textAlign: "center" },
  btn: {
    backgroundColor: "#0B3D91",
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
  },
  btnText: { color: "white", fontWeight: "700" },
  disabled: { opacity: 0.7 },
  link: { marginTop: 18, textAlign: "center" },
});
