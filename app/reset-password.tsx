import { router } from "expo-router";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useResetPasswordScreen } from "../hooks/auth/useResetPasswordScreen";

export default function ResetPasswordScreen() {
  const model = useResetPasswordScreen({
    onPasswordSaved: () => router.replace("/(auth)/sign-in"),
  });

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Set New Password</Text>
      {!model.data.sessionReady ? (
        <ActivityIndicator />
      ) : (
        <>
          <TextInput
            placeholder="New password"
            style={styles.input}
            value={model.data.password}
            onChangeText={model.actions.setPassword}
            secureTextEntry
          />
          <TextInput
            placeholder="Confirm password"
            style={styles.input}
            value={model.data.confirmPassword}
            onChangeText={model.actions.setConfirmPassword}
            secureTextEntry
          />
          <Pressable
            onPress={() => {
              void model.actions.savePassword();
            }}
            disabled={model.loading}
            style={[styles.btn, model.loading ? styles.disabled : null]}
          >
            {model.loading ? <ActivityIndicator color="white" /> : <Text style={styles.btnText}>Save Password</Text>}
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
