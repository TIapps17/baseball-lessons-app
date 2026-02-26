import { Redirect, Stack, useSegments } from "expo-router";
import { ActivityIndicator, View } from "react-native";
import { useAuthSessionState } from "../hooks/auth/useAuthSessionState";

export default function Layout() {
  const auth = useAuthSessionState();
  const segments = useSegments();

  if (!auth.data.ready) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator />
      </View>
    );
  }

  const topSegment = segments[0];
  const inAuthGroup = topSegment === "(auth)";
  const isPublicRoute = topSegment === "payment-return" || topSegment === "reset-password";

  if (!auth.data.signedIn && !inAuthGroup && !isPublicRoute) {
    return <Redirect href="/(auth)/sign-in" />;
  }

  if (auth.data.signedIn && inAuthGroup) {
    return <Redirect href="/(tabs)" />;
  }

  return <Stack screenOptions={{ headerShown: false }} />;
}
