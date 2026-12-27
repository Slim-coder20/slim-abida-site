"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import styles from "./chat.module.css";

type Message = { role: "user" | "assistant"; content: string };

const TEXTS = {
  fr: {
    open: "Ouvrir le chat",
    close: "Fermer le chat",
    title: "Une question ?",
    welcome: "Bonjour ! Posez-moi vos questions sur Slim Abida, sa musique ou ses concerts. (Réponses générées par IA)",
    placeholder: "Votre question…",
    send: "Envoyer",
    error: "Une erreur est survenue. Réessayez plus tard.",
    tooMany: "Trop de messages. Patientez quelques minutes.",
  },
  en: {
    open: "Open chat",
    close: "Close chat",
    title: "Any question?",
    welcome: "Hello! Ask me about Slim Abida, his music or his concerts. (AI-generated answers)",
    placeholder: "Your question…",
    send: "Send",
    error: "Something went wrong. Please try again later.",
    tooMany: "Too many messages. Please wait a few minutes.",
  },
};

// Icône « tête de robot » en SVG, sans bibliothèque à installer
function AiIcon() {
  return (
    <svg
      width="30"
      height="30"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ display: "block", margin: "auto" }}
    >
      <path d="M12 7V4" />
      <circle cx="12" cy="3" r="1" />
      <rect x="4" y="7" width="16" height="13" rx="4" />
      <path d="M2 12v3M22 12v3M9 16.5h6" />
      <circle cx="9" cy="12" r="1" fill="currentColor" />
      <circle cx="15" cy="12" r="1" fill="currentColor" />
    </svg>
  );
}

export default function ChatWidget() {
  const { language } = useLanguage();
  const t = TEXTS[language];
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  // Fait défiler jusqu'au dernier message
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [messages, isOpen]);

  // Remplace le contenu de la dernière bulle (la réponse en cours)
  const updateAnswer = (content: string) =>
    setMessages((prev) => [...prev.slice(0, -1), { role: "assistant", content }]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const question = input.trim();
    if (!question || isLoading) return;

    const history: Message[] = [...messages, { role: "user", content: question }];
    setMessages([...history, { role: "assistant", content: "" }]);
    setInput("");
    setIsLoading(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history }),
      });
      if (res.status === 429) {
        updateAnswer(t.tooMany);
        return;
      }
      if (!res.ok || !res.body) throw new Error(`Erreur ${res.status}`);

      // Lit la réponse morceau par morceau (streaming)
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let answer = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        answer += decoder.decode(value, { stream: true });
        updateAnswer(answer);
      }
      if (!answer) updateAnswer(t.error);
    } catch {
      updateAnswer(t.error);
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <>
      {isOpen && (
        // data-clarity-mask : Microsoft Clarity n'enregistre pas le texte de la conversation
        <section className={styles.panel} aria-label={t.title} data-clarity-mask="True">
          <header className={styles.header}>{t.title}</header>

          <div className={styles.messages} aria-live="polite">
            <p className={styles.assistant}>{t.welcome}</p>
            {messages.map((m, i) => (
              <p key={i} className={m.role === "user" ? styles.user : styles.assistant}>
                {m.content || "…"}
              </p>
            ))}
            <div ref={endRef} />
          </div>

          <form className={styles.form} onSubmit={handleSubmit}>
            <input
              className={styles.input}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={t.placeholder}
              aria-label={t.placeholder}
              maxLength={500}
            />
            <button className={styles.send} type="submit" disabled={isLoading || !input.trim()}>
              {t.send}
            </button>
          </form>
        </section>
      )}

      <button
        type="button"
        className={styles.toggle}
        onClick={() => setIsOpen((open) => !open)}
        aria-label={isOpen ? t.close : t.open}
        aria-expanded={isOpen}
      >
        {isOpen ? "✕" : <AiIcon />}
      </button>
    </>
  );
}
