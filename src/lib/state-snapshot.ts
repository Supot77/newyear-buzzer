import { normalizePublicGameState } from "@/lib/realtime-order";
import { getSupabaseAdmin } from "@/lib/supabase-server";
import type { PublicGameState } from "@/types/game";

export async function fetchPublicState(): Promise<PublicGameState> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.rpc("get_public_state");
  if (error || !data) {
    throw new Error(error?.message || "Failed to fetch game state");
  }
  return normalizePublicGameState(data);
}

export async function broadcastState(state: PublicGameState): Promise<void> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return;

  try {
    const endpoint = `${url.replace(/\/$/, "")}/realtime/v1/api/broadcast`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
      },
      body: JSON.stringify({
        messages: [
          {
            topic: "room:main",
            event: "state_sync",
            payload: state,
          },
        ],
      }),
    });

    if (!res.ok) {
      console.error("Realtime HTTP broadcast failed:", res.status, await res.text());
    }
  } catch (err) {
    console.error("Realtime HTTP broadcast network error:", err);
  }
}

export async function fetchAndBroadcastState(): Promise<PublicGameState> {
  const state = await fetchPublicState();
  await broadcastState(state);
  return state;
}
