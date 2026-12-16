"use client";

import { useEffect, useRef } from "react";
import { resolveAdminHotkeyAction, type AdminHotkeyAction } from "@/lib/admin-hotkeys";
import type { PublicGameState } from "@/types/game";

interface UseAdminHotkeysOptions {
  activeTab: "live" | "setup";
  modalOpen?: boolean;
  busy: boolean;
  state: PublicGameState | null;
  onAction: (action: AdminHotkeyAction) => void;
}

function isTypingElement(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

export function useAdminHotkeys({
  activeTab,
  modalOpen = false,
  busy,
  state,
  onAction,
}: UseAdminHotkeysOptions) {
  const lastOpenAtRef = useRef<number>(0);

  useEffect(() => {
    if (!state) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const isTypingTarget = isTypingElement(e.target) || isTypingElement(document.activeElement);
      const hasModifier = e.ctrlKey || e.metaKey || e.altKey;

      if (activeTab === "live" && !modalOpen && !isTypingTarget && !hasModifier && e.key === " ") {
        e.preventDefault();
      }

      const action = resolveAdminHotkeyAction({
        key: e.key,
        activeTab,
        isTypingTarget,
        hasModifier,
        isRepeat: e.repeat,
        modalOpen,
        busy,
        state,
        nowMs: Date.now(),
        lastOpenAtMs: lastOpenAtRef.current,
      });

      if (!action) return;

      e.preventDefault();
      if (action === "open") {
        lastOpenAtRef.current = Date.now();
      }
      onAction(action);
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeTab, modalOpen, busy, state, onAction]);
}
