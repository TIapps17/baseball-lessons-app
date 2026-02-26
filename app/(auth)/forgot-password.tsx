import { Link } from "expo-router";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useForgotPasswordScreen } from "../../hooks/auth/useForgotPasswordScreen";

export default function ForgotPasswordScreen() {
  const model = useForgotPasswordScreen();

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Reset Password</Text>

      <TextInput
        placeholder="Email"
        style={styles.input}
        value={model.data.email}
        onChangeText={model.actions.setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
      />

      {model.error ? <Text style={styles.error}>{model.error}</Text> : null}
      {model.data.success ? <Text style={styles.success}>{model.data.success}</Text> : null}

      <Pressable
        onPress={() => {
          void model.actions.submit();
        }}
        disabled={model.loading}
        style={[styles.btn, model.loading ? styles.disabled : null]}
      >
        {model.loading ? <ActivityIndicator color="white" /> : <Text style={styles.btnText}>Send Reset Email</Text>}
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
