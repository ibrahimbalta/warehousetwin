"use client";
import React, { useRef, useState, useEffect } from "react";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Bot, Send, User, MessageSquare } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { api, ApiError } from "@/lib/api";
import { useLocaleStore } from "@/lib/i18n";
import { formatDate } from "@/lib/utils";

interface Msg {
  id?: string;
  role: string;
  content: string;
  tool_calls?: { tool?: string; name?: string }[] | null;
  citations?: { type: string; label: string; href: string }[] | null;
  data_timestamp?: string | null;
}
interface Conv { id: string; title: string; updated_at: string }

const SUGGESTIONS_EN = [
  "Which products are below minimum stock?",
  "Which warehouse has the highest utilization?",
  "What is the shortest picking route?",
  "Which products are slow moving?",
];

const SUGGESTIONS_TR = [
  "Hangi ürünler minimum stoğun altında?",
  "Hangi deponun doluluk oranı en yüksek?",
  "En kısa toplama rotası nedir?",
  "Hangi ürünler yavaş hareket ediyor?",
];

function renderFormattedText(text: string) {
  return text.split(/(\*\*[^*]+\*\*|_[^_]+_)/g).map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={idx} className="font-semibold text-slate-900">{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("_") && part.endsWith("_")) {
      return <em key={idx} className="italic text-slate-600">{part.slice(1, -1)}</em>;
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export default function AIAssistantPage() {
  const isTr = useLocaleStore((s) => s.locale) === "tr";
  const tr = (trText: string, enText: string) => (isTr ? trText : enText);
  const suggestions = isTr ? SUGGESTIONS_TR : SUGGESTIONS_EN;
  const qc = useQueryClient();
  const [messages, setMessages] = useState<Msg[]>([]);
  const [convId, setConvId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [error, setError] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  const { data: convs = [] } = useQuery<Conv[]>({ queryKey: ["ai-convs"], queryFn: () => api.get("/ai/conversations") });

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);

  const send = useMutation({
    mutationFn: (message: string) =>
      api.post<Msg & { conversation_id: string }>("/ai/chat", { message, conversation_id: convId, locale: isTr ? "tr" : "en" }),
    onSuccess: (res) => {
      setConvId(res.conversation_id);
      setMessages((m) => [
        ...m,
        {
          role: "assistant",
          content: res.content,
          tool_calls: res.tool_calls,
          citations: res.citations,
          data_timestamp: res.data_timestamp,
        },
      ]);
      qc.invalidateQueries({ queryKey: ["ai-convs"] });
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : tr("Asistan isteği başarısız oldu", "Assistant request failed")),
  });

  const submit = (text: string) => {
    if (text.trim().length < 2) return;
    setError("");
    setMessages((m) => [...m, { role: "user", content: text }]);
    setInput("");
    send.mutate(text);
  };

  const openConv = async (id: string) => {
    const msgs = await api.get<Msg[]>(`/ai/conversations/${id}/messages`);
    setConvId(id);
    setMessages(msgs);
  };

  return (
    <div className="grid gap-3 lg:grid-cols-[260px_1fr] lg:gap-4">
      <Card className="max-h-44 overflow-y-auto lg:h-[calc(100vh-9rem)] lg:max-h-none">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">{tr("Sohbetler", "Conversations")}</CardTitle>
          <Button size="sm" variant="outline" onClick={() => { setConvId(null); setMessages([]); }}>
            {tr("Yeni sohbet", "New chat")}
          </Button>
        </CardHeader>
        <CardContent className="space-y-1">
          {convs.length === 0 && (
            <p className="py-2 text-xs text-slate-500">{tr("Henüz sohbet yok.", "No conversations yet.")}</p>
          )}
          {convs.map((c) => (
            <button key={c.id} onClick={() => openConv(c.id)}
              className={`flex w-full items-start gap-2 rounded-lg p-2 text-left text-xs transition-colors hover:bg-slate-100 ${c.id === convId ? "bg-blue-50 font-medium text-blue-800 ring-1 ring-blue-200" : "text-slate-700"}`}>
              <MessageSquare className={`mt-0.5 h-3 w-3 shrink-0 ${c.id === convId ? "text-blue-600" : "text-slate-400"}`} />
              <span>{c.title}</span>
            </button>
          ))}
        </CardContent>
      </Card>

      <Card className="flex h-[calc(100dvh-16rem)] flex-col lg:h-[calc(100vh-9rem)]">
        <CardHeader className="border-b border-slate-200">
          <CardTitle className="flex items-center gap-2 text-slate-900">
            <Bot className="h-5 w-5 text-blue-600" />
            {tr("Yapay Zeka Operasyon Asistanı", "AI Operations Assistant")}
          </CardTitle>
          <p className="text-xs text-slate-500">
            {tr(
              "Yanıtlar yalnızca doğrulanmış arka uç araçlarını kullanır — serbest SQL yok, uydurma metrik yok.",
              "Answers use only verified backend tools — no free-form SQL, no invented metrics."
            )}
          </p>
        </CardHeader>
        <CardContent className="flex-1 space-y-4 overflow-y-auto py-4">
          {messages.length === 0 && (
            <div className="space-y-2">
              <p className="text-sm text-slate-500">{tr("Şu sorulardan birini deneyin:", "Try one of these questions:")}</p>
              {suggestions.map((s) => (
                <button key={s} onClick={() => submit(s)} className="block w-full rounded-lg border border-slate-200 bg-slate-50 p-3 text-left text-sm text-slate-700 transition-colors hover:border-blue-400 hover:bg-blue-50/50">{s}</button>
              ))}
            </div>
          )}
          {messages.map((m, i) => (
            <div key={i} className={`flex gap-3 ${m.role === "user" ? "justify-end" : ""}`}>
              {m.role !== "user" && <Bot className="mt-1 h-5 w-5 shrink-0 text-blue-600" />}
              <div className={`max-w-[80%] rounded-xl p-3 text-sm ${m.role === "user" ? "bg-blue-600 text-white" : "border border-slate-200 bg-slate-50 text-slate-800"}`}>
                <p className="whitespace-pre-wrap">{m.role === "user" ? m.content : renderFormattedText(m.content)}</p>
                {m.tool_calls && m.tool_calls.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {m.tool_calls.map((t, j) => <Badge key={j} variant="outline">{t.tool || t.name || tr("araç", "tool")}</Badge>)}
                  </div>
                )}
                {m.citations && m.citations.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {m.citations.map((c, k) => (
                      <Link key={k} href={c.href} className="rounded bg-blue-100 px-2 py-0.5 font-mono text-[11px] text-blue-800 hover:bg-blue-200">
                        ↗ {c.label}
                      </Link>
                    ))}
                  </div>
                )}
                {m.data_timestamp && (
                  <p className="mt-1 text-[10px] text-slate-500">
                    {tr("Veri tarihi:", "Data as of")} {formatDate(m.data_timestamp)}
                  </p>
                )}
              </div>
              {m.role === "user" && <User className="mt-1 h-5 w-5 shrink-0 text-slate-500" />}
            </div>
          ))}
          {send.isPending && <p className="text-sm text-slate-500">{tr("Düşünüyor…", "Thinking…")}</p>}
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div ref={endRef} />
        </CardContent>
        <form className="flex gap-2 border-t border-slate-200 p-4" onSubmit={(e) => { e.preventDefault(); submit(input); }}>
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={tr("Stok, doluluk, rotalar, anomaliler hakkında sorun…", "Ask about stock, utilization, routes, anomalies…")}
          />
          <Button type="submit" disabled={send.isPending}><Send className="h-4 w-4" /></Button>
        </form>
      </Card>
    </div>
  );
}
