import { useEffect, useRef, useCallback } from "react";
import { useAuthStore } from "./auth-store";

type EventHandler = (event: string, payload: unknown) => void;

export function useWebSocket(onMessage?: EventHandler) {
  const wsRef = useRef<WebSocket | null>(null);
  const activeOrgId = useAuthStore((s) => s.activeOrgId);

  const connect = useCallback(() => {
    const token = localStorage.getItem("wt_access_token");
    if (!token || !activeOrgId) return null;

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

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        onMessage?.(msg.event, msg.payload);
      } catch {
        // ignore non-json frames
      }
    };

    ws.onclose = () => {
      setTimeout(connect, 3000);
    };

    return ws;
  }, [activeOrgId, onMessage]);

  useEffect(() => {
    const ws = connect();
    return () => {
      ws?.close();
    };
  }, [connect]);

  return wsRef;
}
