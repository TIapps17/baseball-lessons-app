import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { supabase } from "./supabase";

type CheckoutResponse = {
  url?: string;
  traceId?: string;
};

type CreateBookingResponse = {
  ok?: boolean;
  booking_id?: string;
  error?: string;
  message?: string;
};

type FunctionResponse = {
  ok?: boolean;
  error?: string;
  message?: string;
};

function getFunctionMessage(data: unknown, fallback: string) {
  if (data && typeof data === "object") {
    const response = data as FunctionResponse;
    if (response.error) return response.error;
    if (response.message) return response.message;
  }
  return fallback;
}

export async function openCheckoutForBooking(bookingId: string) {
  const returnUrl = Linking.createURL("payment-return");

  const { data, error } = await supabase.functions.invoke<CheckoutResponse>(
    "create-checkout-session",
    {
      body: { booking_id: bookingId, return_url: returnUrl },
    },
  );

  if (error) throw new Error(error.message);
  if (!data?.url) throw new Error("No checkout URL returned");

  await WebBrowser.openAuthSessionAsync(data.url, returnUrl);
  return data;
}

export async function createPendingBooking(slotId: string, productId: string) {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Not signed in");

  const { data, error } = await supabase.rpc("create_pending_booking", {
    p_slot_id: slotId,
    p_product_id: productId,
    p_user_id: userData.user.id,
  });

  if (error) throw new Error(error.message);

  const response = data as CreateBookingResponse | null;
  if (!response?.ok || !response.booking_id) {
    throw new Error(response?.error ?? response?.message ?? "Booking was not created");
  }

  return response;
}

export async function cancelBooking(bookingId: string, reason?: string) {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Not signed in");

  const { data, error } = await supabase.functions.invoke<FunctionResponse>("cancel-booking", {
    body: { booking_id: bookingId, user_id: userData.user.id, reason: reason ?? null },
  });

  if (error) throw new Error(getFunctionMessage(data, error.message));
  if (data?.error) throw new Error(data.error);
  return data;
}

export async function rescheduleBooking(bookingId: string, newSlotId: string) {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Not signed in");

  const { data, error } = await supabase.functions.invoke<FunctionResponse>("reschedule-booking", {
    body: {
      booking_id: bookingId,
      user_id: userData.user.id,
      new_slot_id: newSlotId,
    },
  });

  if (error) throw new Error(getFunctionMessage(data, error.message));
  if (data?.error) throw new Error(data.error);
  return data;
}
