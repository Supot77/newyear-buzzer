"use client";

import { useCallback, useEffect, useState } from "react";
import { isNewerOrEqualState, normalizePublicGameState } from "@/lib/realtime-order";
import { getSupabaseBrowser } from "@/lib/supabase-browser";
import type { PublicGameState } from "@/types/game";

export function useGameRealtime() {
  const [state, setState] = useState<PublicGameState | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const applyState = useCallback((rawNext: PublicGameState) => {
    const next = normalizePublicGameState(rawNext);
    setState((prev) => (isNewerOrEqualState(prev, next) ? next : prev));
  }, []);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/state", { cache: "no-store" });
      const json = (await res.json()) as { ok: boolean; state?: PublicGameState; error?: string };
      if (json.ok && json.state) {
        applyState(json.state);
        setError(null);
      } else {
        setError(json.error || "ไม่สามารถโหลดสถานะเกมได้");
      }
    } catch {
      setError("เชื่อมต่อเซิร์ฟเวอร์ไม่ได้");
    }
  }, [applyState]);

  useEffect(() => {
    const supabase = getSupabaseBrowser();
    let subscribed = false;

    const fallbackTimer = setTimeout(() => {
      if (!subscribed) void refresh();
    }, 800);

    const channel = supabase
      ? supabase
          .channel("room:main", { config: { broadcast: { self: false } } })
          .on("broadcast", { event: "state_sync" }, (msg) => {
            if (msg.payload) {
              applyState(msg.payload as PublicGameState);
            }
          })
          .subscribe((status) => {
            const ok = status === "SUBSCRIBED";
            subscribed = ok;
            setIsConnected(ok);
            if (ok) {
              void refresh();
            }
          })
      : null;

    if (!supabase) {
      void refresh();
    }

    const onVisibilityOrOnline = () => {
      if (document.visibilityState === "visible") {
        void refresh();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityOrOnline);
    window.addEventListener("online", onVisibilityOrOnline);

    return () => {
      clearTimeout(fallbackTimer);
      document.removeEventListener("visibilitychange", onVisibilityOrOnline);
      window.removeEventListener("online", onVisibilityOrOnline);
      if (supabase && channel) {
        void supabase.removeChannel(channel);
      }
    };
  }, [applyState, refresh]);

  // Self-healing poll only when Realtime socket is disconnected
  useEffect(() => {
    if (isConnected) return;
    const id = setInterval(() => {
      void refresh();
    }, 5000);
    return () => clearInterval(id);
  }, [isConnected, refresh]);

  return { state, isConnected, error, refresh, applyState };
}
