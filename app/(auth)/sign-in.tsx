import { Link, router } from "expo-router";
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
import { useSignInScreen } from "../../hooks/auth/useSignInScreen";

export default function SignIn() {
  const model = useSignInScreen({
    onSignedIn: () => {
      router.replace("/(tabs)");
    },
  });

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
          value={model.data.email}
          onChangeText={model.actions.setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
        />

        <TextInput
          placeholder="Password"
          style={styles.input}
          secureTextEntry
          value={model.data.password}
          onChangeText={model.actions.setPassword}
        />

        <Pressable
          onPress={() => {
            void model.actions.toggleRememberEmail();
          }}
          style={styles.rememberRow}
        >
          <View style={[styles.checkbox, model.data.rememberEmail ? styles.checkboxOn : null]}>
            {model.data.rememberEmail ? <Text style={styles.checkmark}>✓</Text> : null}
          </View>
          <Text style={styles.rememberText}>Remember email</Text>
        </Pressable>

        {model.error ? <Text style={styles.error}>{model.error}</Text> : null}

        <Pressable
          style={[styles.btn, model.loading ? { opacity: 0.7 } : null]}
          onPress={() => {
            void model.actions.signIn();
          }}
          disabled={model.loading}
        >
          {model.loading ? (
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
