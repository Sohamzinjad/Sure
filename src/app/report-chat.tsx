"use client";
import { useState, useRef, useEffect } from "react";
import { MessagesSquare, Send, Trash2, ShieldCheck } from "lucide-react";
import { api, RequestError, type Story } from "./format";
import type { CoachResponse } from "@/lib/coach";
type Turn = CoachResponse & { question: string };
export function ReportChat({
  story,
  expired,
}: {
  story: Story;
  expired: () => void;
}) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState("");
  const [error, setError] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const thread = useRef<HTMLDivElement>(null);
  const active = useRef(true);
  const { analysis, person } = story;
  const topics = [
    "What should I check first?",
    ...(person.profileId === "rahul-v1"
      ? [
          "Why was October excluded?",
          "What if I repay ₹50,000?",
          "Explain my utilisation",
        ]
      : person.profileId === "priya-v1"
        ? ["Which account is unfamiliar?", "What is overdue?"]
        : ["Why is utilisation unavailable?", "Explain credit age"]),
    "How many enquiries?",
  ];
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  useEffect(() => {
    const log = thread.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [turns, pending]);
  async function ask(text: string) {
    const message = text.trim();
    if (pending || !message) return;
    setError(false);
    setPending(message);
    setDraft("");
    try {
      const result = await api<CoachResponse>(
        "analyses/" + analysis.id + "/coach",
        { message, previous: turns.at(-1)?.topic ?? undefined },
      );
      if (active.current)
        setTurns((t) => [...t.slice(-9), { ...result, question: message }]);
    } catch (e) {
      if (!active.current) return;
      if (e instanceof RequestError && e.status === 401) {
        expired();
        return;
      }
      setError(true);
      setDraft(message);
    } finally {
      if (active.current) {
        setPending("");
        requestAnimationFrame(() =>
          field.current?.focus({ preventScroll: true }),
        );
      }
    }
  }
  return (
    <div className="chatgrid">
      <section className="surface chat">
        <div className="split">
          <div className="line">
            <MessagesSquare aria-hidden="true" />
            <h2>Ask Score Coach</h2>
          </div>
          <button
            className="quiet"
            aria-label="Clear chat"
            disabled={!!pending || (!turns.length && !draft)}
            onClick={() => {
              setTurns([]);
              setDraft("");
              setError(false);
              field.current?.focus();
            }}
          >
            <Trash2 size={16} />
            Clear chat
          </button>
        </div>
        <div
          role="log"
          aria-label="Conversation"
          tabIndex={0}
          className="thread"
          ref={thread}
        >
          <div className="bubble">
            Let’s explore {person.name}’s report. Ask about a recommendation or
            choose a question to get started.
          </div>
          {turns.map((turn, i) => (
            <div key={i}>
              <div className="bubble mine">{turn.question}</div>
              <div className="bubble">
                {turn.reply}
                <small>
                  {turn.source === "openai" ? "AI-assisted" : "Local rules"} ·
                  Report {analysis.ruleVersion}
                </small>
              </div>
            </div>
          ))}
          {pending && (
            <>
              <div className="bubble mine">{pending}</div>
              <div className="bubble">Checking the report…</div>
            </>
          )}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void ask(draft);
          }}
        >
          <label htmlFor="question">Ask about this report</label>
          <div className="composer">
            <input
              id="question"
              maxLength={400}
              ref={field}
              value={draft}
              autoComplete="off"
              placeholder="What should I check first?"
              disabled={!!pending}
              aria-describedby="chat-privacy"
              onChange={(e) => setDraft(e.target.value)}
            />
            <button className="primary" disabled={!!pending || !draft.trim()}>
              Send <Send size={16} />
            </button>
          </div>
          {error && (
            <p className="error" role="alert">
              Couldn’t load an answer. Please send your question again.
            </p>
          )}
          <p id="chat-privacy">
            Use fictional details only. Leaving Coach clears the conversation.
          </p>
        </form>
      </section>
      <aside className="surface ideas">
        <h2>Try asking</h2>
        {topics.map((q) => (
          <button
            key={q}
            className="suggestion"
            disabled={!!pending}
            onClick={() => ask(q)}
          >
            {q}
          </button>
        ))}
        <div className="notice">
          <ShieldCheck aria-hidden="true" size={20} />
          <p>
            When enabled, OpenAI receives selected keywords and categories. Your
            full question, identity and amounts stay out of the model request.
          </p>
          <p>
            Score Coach calculates each scenario from the original report. No
            payments are made.
          </p>
        </div>
      </aside>
    </div>
  );
}
