import { useEffect, useRef, useCallback } from "react";
import { create } from "zustand";
import { useAuthStore } from "./auth-store";

export type WsConnectionState = "connected" | "synchronizing" | "delayed" | "disconnected" | "error";

interface ConnectionStoreState {
  status: WsConnectionState;
  lastEventAt: number | null;
  setStatus: (status: WsConnectionState) => void;
  markEvent: () => void;
}

export const useConnectionStore = create<ConnectionStoreState>((set) => ({
  status: "disconnected",
  lastEventAt: null,
  setStatus: (status) => set({ status }),
  markEvent: () => set({ status: "connected", lastEventAt: Date.now() }),
}));

type EventHandler = (event: string, payload: unknown) => void;

export function useWebSocket(onMessage?: EventHandler) {
  const wsRef = useRef<WebSocket | null>(null);
  const retryRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeOrgId = useAuthStore((s) => s.activeOrgId);
  const setStatus = useConnectionStore((s) => s.setStatus);
  const markEvent = useConnectionStore((s) => s.markEvent);

  const connect = useCallback(() => {
    const token = typeof window !== "undefined" ? localStorage.getItem("wt_access_token") : null;
    if (!token || !activeOrgId) {
      setStatus("disconnected");
      return null;
    }

    setStatus("synchronizing");

    const apiBase = (process.env.NEXT_PUBLIC_API_URL || "").replace(/\/$/, "");
    let wsBase: string;
    if (apiBase) {
      wsBase = apiBase.replace(/^https:\/\//, "wss://").replace(/^http:\/\//, "ws://");
    } else {
      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      wsBase = `${protocol}//${window.location.host}`;
    }
    const url = `${wsBase}/ws/live?token=${encodeURIComponent(token)}&org_id=${encodeURIComponent(activeOrgId)}`;

    const ws = new WebSocket(url);
    wsRef.current = ws;

    ws.onopen = () => {
      retryRef.current = 0;
      setStatus("connected");
    };

    ws.onmessage = (ev) => {
      markEvent();
      try {
        const msg = JSON.parse(ev.data);
        onMessage?.(msg.event, msg.payload);
      } catch {
        // ignore non-json frames
      }
    };

    ws.onerror = () => {
      setStatus("error");
    };

    ws.onclose = () => {
      setStatus("disconnected");
      const delayMs = Math.min(30_000, 2000 * Math.pow(1.6, retryRef.current));
      retryRef.current += 1;
      timerRef.current = setTimeout(connect, delayMs);
    };

    return ws;
  }, [activeOrgId, onMessage, setStatus, markEvent]);

  useEffect(() => {
    const ws = connect();
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (ws) {
        ws.onclose = null;
        ws.close();
      }
    };
  }, [connect]);

  return wsRef;
}
