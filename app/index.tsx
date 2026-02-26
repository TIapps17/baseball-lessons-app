import { Redirect } from "expo-router";
import { ActivityIndicator, View } from "react-native";
import { useAuthSessionState } from "../hooks/auth/useAuthSessionState";

export default function Index() {
  const auth = useAuthSessionState();

  if (!auth.data.ready) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator />
      </View>
    );
  }

  // If signed in, go to tabs. If not, go to sign-in.
  return auth.data.signedIn ? <Redirect href="/(tabs)" /> : <Redirect href="/(auth)/sign-in" />;
}
