import { getCurrentUser, upsertClientProfile } from "../auth/authService";

export async function fetchProfileEmailEnsuringProfileRow() {
  const user = await getCurrentUser();
  const email = user?.email ?? null;

  if (user?.id) {
    await upsertClientProfile(user.id, user.email ?? "");
  }

  return { email };
}
