import * as Linking from "expo-linking";
import { Link } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { supabase } from "../../lib/supabase";

export default function ForgotPasswordScreen() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function onSubmit() {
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
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo,
      });

      if (resetErr) {
        setError(resetErr.message);
        return;
      }

      setSuccess("Password reset email sent. Check your inbox.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Reset Password</Text>

      <TextInput
        placeholder="Email"
        style={styles.input}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
      />

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {success ? <Text style={styles.success}>{success}</Text> : null}

      <Pressable onPress={onSubmit} disabled={loading} style={[styles.btn, loading ? styles.disabled : null]}>
        {loading ? <ActivityIndicator color="white" /> : <Text style={styles.btnText}>Send Reset Email</Text>}
      </Pressable>

      <Link href="/(auth)/sign-in" style={styles.link}>
        Back to sign in
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: "center", padding: 20, gap: 12 },
  title: { fontSize: 28, textAlign: "center", fontWeight: "700" },
  input: { borderWidth: 1, padding: 12, borderRadius: 10 },
  error: { color: "#B00020", textAlign: "center" },
  success: { color: "#15616D", textAlign: "center" },
  btn: {
    backgroundColor: "#0B3D91",
    padding: 14,
    borderRadius: 12,
    alignItems: "center",
  },
  btnText: { color: "white", fontWeight: "800" },
  disabled: { opacity: 0.7 },
  link: { marginTop: 10, textAlign: "center" },
});
