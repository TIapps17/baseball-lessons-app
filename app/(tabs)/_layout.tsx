import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { UI } from "../../constants/theme";

export default function TabsLayout() {
  return (
    <Tabs
      initialRouteName="welcome"
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: UI.colors.primary,
        tabBarInactiveTintColor: UI.colors.textMuted,
        tabBarLabelStyle: {
          fontSize: 12,
          fontWeight: "600",
        },
        tabBarStyle: {
          height: 68,
          paddingBottom: 10,
          paddingTop: 8,
          borderTopColor: UI.colors.border,
          backgroundColor: UI.colors.surface,
        },
      }}
    >
      <Tabs.Screen
        name="welcome"
        options={{
          title: "Welcome",
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="home-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="index"
        options={{
          title: "Book",
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="baseball-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="lessons"
        options={{
          title: "My Lessons",
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="calendar-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: "Profile",
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="person-outline" size={size} color={color} />
          ),
        }}
      />
    </Tabs>
  );
}
