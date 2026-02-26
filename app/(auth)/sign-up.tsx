import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Link, router } from "expo-router";
import { useSignUpScreen } from "../../hooks/auth/useSignUpScreen";

export default function SignUp() {
  const model = useSignUpScreen({
    onSignedUp: () => {
      router.replace("/");
    },
  });

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Create Account</Text>

      <TextInput
        placeholder="Email"
        style={styles.input}
        value={model.data.email}
        onChangeText={model.actions.setEmail}
        autoCapitalize="none"
      />

      <TextInput
        placeholder="Password"
        style={styles.input}
        secureTextEntry
        value={model.data.password}
        onChangeText={model.actions.setPassword}
      />

      {model.error ? <Text style={styles.error}>{model.error}</Text> : null}

      <Pressable
        onPress={() => {
          void model.actions.signUp();
        }}
        disabled={model.loading}
        style={[styles.btn, model.loading ? styles.disabled : null]}
      >
        {model.loading ? <ActivityIndicator color="white" /> : <Text style={styles.btnText}>Sign Up</Text>}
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
