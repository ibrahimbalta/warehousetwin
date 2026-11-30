import { useEffect, useRef, useCallback } from "react";
import { useAuthStore } from "./auth-store";

type EventHandler = (event: string, payload: unknown) => void;

export function useWebSocket(onMessage?: EventHandler) {
  const wsRef = useRef<WebSocket | null>(null);
  const activeOrgId = useAuthStore((s) => s.activeOrgId);

  const connect = useCallback(() => {
    const token = localStorage.getItem("wt_access_token");
    if (!token || !activeOrgId) return null;

    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const host = window.location.host;
    const url = `${protocol}//${host}/ws/live?token=${encodeURIComponent(token)}&org_id=${encodeURIComponent(activeOrgId)}`;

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
