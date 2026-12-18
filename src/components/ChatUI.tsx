'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState, useRef } from 'react';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@radix-ui/react-accordion';
import { ChevronDown, ChevronUp, Copy, Check, Plus, Lock, Trash2 } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { buildChatContext, type ChatTurn } from '@/lib/chatbot/context';
import {
  addChatMessage,
  applySummary,
  getChatContext,
  getChatMessages,
  useChatSessions,
} from '@/lib/local-db/chat';
import { isLocalDbAvailable } from '@/lib/local-db/db';

type Message = ChatTurn | { role: 'system'; content: string };

export default function ChatUI({ dailyLimit }: { dailyLimit: number }) {
  const params = useParams();
  const router = useRouter();

  // The [[...chatSessionId]] page always redirects server-side to a session
  // URL before this component ever mounts (see app/chatbot/.../page.tsx), so
  // this is guaranteed to be present on mount. Private mode then swaps the
  // URL to a bare /chatbot (no session id), so the id is mirrored into state
  // to survive that and to restore the URL when private mode is turned off.
  const urlSessionId = (params?.chatSessionId as string[] | undefined)?.[0];
  const [chatSessionId, setChatSessionId] = useState(urlSessionId as string);
  if (urlSessionId && urlSessionId !== chatSessionId) setChatSessionId(urlSessionId);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const sessions = useChatSessions();
  const [isOpen, setIsOpen] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [isReasoning, setIsReasoning] = useState(false);
  const [isSummarizing, setIsSummarizing] = useState(false);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Private mode keeps the conversation in this component's state only:
  // nothing is written to the browser database.
  const [isPrivate, setIsPrivate] = useState(false);
  // null until checked; false when the browser refuses IndexedDB, in which
  // case the chat still works but nothing is saved.
  const [storageAvailable, setStorageAvailable] = useState<boolean | null>(null);
  // A write failed mid-session (quota, a dropped connection). Kept apart from
  // storageAvailable so the messages on screen are not reloaded away.
  const [storageWriteFailed, setStorageWriteFailed] = useState(false);
  const saving = !isPrivate && storageAvailable === true;
  // Which session's saved history is on screen. Sending waits for it: a load
  // still in flight would otherwise replace a conversation already started.
  const [loadedHistoryFor, setLoadedHistoryFor] = useState<string | null>(null);
  const historyKey = `${chatSessionId}:${saving}`;
  const ready = storageAvailable !== null && loadedHistoryFor === historyKey;
  // The rolling summary for conversations that are not saved (private mode,
  // or no storage). Saved chats keep theirs in the browser database.
  const unsavedSummary = useRef<{ summary: string | null; summarizedCount: number }>({
    summary: null,
    summarizedCount: 0,
  });

  // replaceState (not router.replace) so nothing re-renders from the server:
  // Next syncs native history calls into usePathname/useParams on its own.
  const handlePrivateChange = (checked: boolean) => {
    window.history.replaceState(null, '', checked ? '/chatbot' : `/chatbot/${chatSessionId}`);
    setIsPrivate(checked);
  };

  const handleCopy = (content: string, idx: number) => {
    navigator.clipboard.writeText(content);
    setCopiedIdx(idx);
    setTimeout(() => setCopiedIdx(null), 2000);
  };

  useEffect(() => {
    isLocalDbAvailable().then(setStorageAvailable);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const loadMessages = async () => {
      setMessages([]);
      setLoading(false);
      setIsStreaming(false);
      setIsReasoning(false);
      setIsSummarizing(false);
      setError(null);
      unsavedSummary.current = { summary: null, summarizedCount: 0 };
      if (saving) {
        const stored = await getChatMessages(chatSessionId);
        if (cancelled) return;
        setMessages(stored);
      }
      setLoadedHistoryFor(`${chatSessionId}:${saving}`);
    };

    loadMessages();
    return () => {
      cancelled = true;
    };
  }, [chatSessionId, saving]);

  const handleSend = async () => {
    if (!input.trim()) return;

    const userMessage: ChatTurn = { role: 'user', content: input };
    const sessionId = chatSessionId;
    const history = [...messages, userMessage].filter((m): m is ChatTurn => m.role !== 'system');
    setMessages((prev) => [...prev, userMessage]);
    setInput('');
    setLoading(true);
    setError(null);

    // Sending waits for the storage check (the input is disabled until then),
    // so this is always known here.
    let save = saving;

    // Saved chats write the question first, so it survives a failed answer.
    // If the browser refuses the write, this message goes out unsaved.
    let context;
    if (save) {
      try {
        await addChatMessage(sessionId, userMessage);
        context = await getChatContext(sessionId);
      } catch {
        save = false;
        setStorageWriteFailed(true);
      }
    }
    if (!context) {
      const { summary, summarizedCount } = unsavedSummary.current;
      context = buildChatContext(history, summary, summarizedCount);
    }

    let res: Response;
    try {
      res = await fetch('/api/chat/send', {
        method: 'POST',
        body: JSON.stringify({ summary: context.summary, messages: context.messages }),
      });
    } catch {
      setError('Failed to send message.');
      setLoading(false);
      return;
    }

    if (!res.ok || !res.body) {
      const data = await res.json().catch(() => null);
      setError(data?.error ?? 'Failed to send message.');
      setLoading(false);
      return;
    }

    setLoading(false);
    setIsStreaming(true);

    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buffer = '';
    let fullText = '';
    // Defer the assistant bubble until the first real text arrives
    let assistantAdded = false;
    try {
      let chunk = await reader.read();
      while (!chunk.done) {
        buffer += dec.decode(chunk.value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? ''; // keep incomplete last line

        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line);

          switch (event.type) {
            case 'response.output_text.delta':
              if (!event.delta) continue;
              fullText += event.delta;
              if (!assistantAdded) {
                assistantAdded = true;
                setMessages((prev) => [
                  ...prev,
                  { role: 'assistant' as const, content: event.delta },
                ]);
              } else {
                setMessages((prev) => {
                  const last = prev[prev.length - 1];
                  return [...prev.slice(0, -1), { ...last, content: last.content + event.delta }];
                });
              }
              break;

            case 'response.output_item.added':
              if (event.item.type === 'reasoning') setIsReasoning(true);
              break;

            case 'response.output_item.done':
              if (event.item.type === 'reasoning') setIsReasoning(false);
              break;

            case 'response.completed':
              setIsStreaming(false);
              // Only a complete answer is saved; a broken stream saves nothing.
              // In the background: the screen never waits on storage.
              if (save) {
                addChatMessage(sessionId, { role: 'assistant', content: fullText }).catch(() =>
                  setStorageWriteFailed(true)
                );
              }
              break;

            case 'service.unavailable':
              setError(typeof event.error === 'string' ? event.error : 'Failed to send message.');
              setIsSummarizing(false);
              setIsReasoning(false);
              break;

            case 'summary.started':
              setIsSummarizing(true);
              break;

            case 'summary.completed':
              setIsSummarizing(false);
              if (typeof event.summary === 'string' && typeof event.covered === 'number') {
                // `covered` counts the sent messages; the stored count is absolute.
                const summarizedCount = context.firstIndex + event.covered;
                if (save) {
                  applySummary(sessionId, event.summary, summarizedCount).catch(() =>
                    setStorageWriteFailed(true)
                  );
                } else unsavedSummary.current = { summary: event.summary, summarizedCount };
              }
              break;
          }
        }
        chunk = await reader.read();
      }
    } catch {
      setError('The answer was interrupted. Please send your message again.');
      setIsSummarizing(false);
      setIsReasoning(false);
    }
    setIsStreaming(false);
  };

  // Warn before a reload/close throws away an unsaved private conversation.
  useEffect(() => {
    if (!isPrivate || messages.length === 0) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isPrivate, messages.length]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="max-w-4xl mx-auto pb-4 pt-16 px-4 h-[calc(100dvh-2.5rem)] min-h-96 flex-none flex flex-col text-foreground bg-background w-full outline-none"
    >
      <div className="flex items-center justify-between mb-4 border-b border-border pb-4">
        <h1 className="text-3xl font-bold uppercase flex items-center gap-3">
          AI Chatbot
          {isPrivate && (
            <span className="flex items-center gap-1.5 text-base font-medium text-muted-foreground">
              <Lock className="w-4 h-4" aria-hidden="true" />· Private
            </span>
          )}
        </h1>
        <div className="flex items-center gap-4">
          {/* Switch stays rightmost so it doesn't shift when the button label changes width */}
          <button
            onClick={() => {
              if (!isPrivate) return router.push('/chatbot/' + crypto.randomUUID());
              setMessages([]);
              // The summary belongs to the cleared conversation.
              unsavedSummary.current = { summary: null, summarizedCount: 0 };
            }}
            className="flex items-center gap-1.5 border border-border text-foreground px-4 py-2 rounded uppercase text-sm tracking-wide hover:bg-muted transition"
          >
            {isPrivate ? (
              <Trash2 className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Plus className="w-4 h-4" aria-hidden="true" />
            )}
            {isPrivate ? 'Clear chat' : 'New Chat'}
          </button>
          <div className="flex items-center gap-2 whitespace-nowrap">
            <Switch
              id="private-mode"
              checked={isPrivate}
              onCheckedChange={handlePrivateChange}
              disabled={loading || isStreaming}
            />
            <label htmlFor="private-mode" className="text-sm cursor-pointer select-none">
              Private mode
            </label>
          </div>
        </div>
      </div>

      {!isPrivate && (
        <Accordion
          type="single"
          collapsible
          className="relative mb-6 border border-border rounded-lg shadow-sm w-full"
          onValueChange={(value) => setIsOpen(!!value)}
        >
          <AccordionItem value="history">
            <AccordionTrigger className="cursor-pointer flex justify-between items-center text-lg font-medium px-4 py-3 bg-muted text-muted-foreground hover:bg-muted/80 rounded-t-lg w-full">
              <span>Previous Chat Sessions</span>
              {isOpen ? (
                <ChevronUp className="w-5 h-5" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-5 h-5" aria-hidden="true" />
              )}
            </AccordionTrigger>
            {/* Overlays the chat instead of pushing it down: the page is fixed-height,
                so an in-flow list would squeeze the messages. */}
            <AccordionContent className="absolute inset-x-0 top-full z-20 mt-1 p-4 space-y-3 max-h-[min(18.75rem,45dvh)] overflow-y-auto bg-card text-card-foreground rounded-lg border border-border shadow-lg">
              {sessions === undefined && <p className="text-sm text-muted-foreground">Loading…</p>}
              {sessions?.length === 0 && (
                <p className="text-sm text-muted-foreground">No previous chats found.</p>
              )}
              {sessions?.map((session) => (
                <Link
                  key={session.id}
                  href={`/chatbot/${session.id}`}
                  className="block border border-border rounded-md p-3 bg-background text-foreground hover:bg-muted transition w-full"
                >
                  <p className="truncate text-sm text-muted-foreground">{session.title}</p>
                </Link>
              ))}
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      )}

      <div
        className={`flex-1 min-h-0 overflow-hidden flex flex-col border rounded-lg text-card-foreground shadow relative w-full transition-colors duration-300 ${
          isPrivate
            ? 'border-dashed border-muted-foreground/60 bg-muted/50'
            : 'border-border bg-card'
        }`}
      >
        <div
          role="log"
          aria-label="Chat messages"
          aria-live="polite"
          className="flex-1 overflow-y-auto p-4 space-y-4 flex flex-col"
        >
          {isPrivate && messages.length === 0 && (
            <div
              role="note"
              className="m-auto max-w-sm text-center flex flex-col items-center gap-2 text-muted-foreground"
            >
              <Lock className="w-8 h-8" aria-hidden="true" />
              <p className="text-lg font-semibold text-foreground">
                Private chat. Not saved, even in this browser.
              </p>
              <p className="text-sm">
                This conversation lives only in this page&apos;s memory and disappears when you
                reload, leave the page or turn private mode off. Your messages are still sent to
                OpenAI to generate replies.
              </p>
            </div>
          )}
          {!isPrivate && (storageAvailable === false || storageWriteFailed) && (
            <p role="note" className="text-sm text-muted-foreground text-center">
              History can&apos;t be saved in this browser.
            </p>
          )}
          {messages.map((msg, idx) => (
            <div
              key={idx}
              className={`relative ${
                msg.role === 'user' ? 'self-end' : 'self-start'
              } ${msg.role === 'user' ? 'sm:max-w-prose max-w-[85%]' : 'w-[95%]'}`}
            >
              <div
                className={`relative whitespace-pre-wrap px-4 py-3 rounded-md text-sm ${
                  msg.role === 'user'
                    ? 'bg-secondary text-secondary-foreground pr-9'
                    : 'text-foreground pr-9'
                }`}
              >
                {!(isStreaming && idx === messages.length - 1) && (
                  <button
                    onClick={() => handleCopy(msg.content, idx)}
                    className="absolute top-2 right-2 p-1 rounded opacity-40 hover:opacity-100 transition-opacity cursor-pointer"
                    aria-label="Copy message"
                  >
                    {copiedIdx === idx ? (
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span role="status" className="sr-only">
                      {copiedIdx === idx ? 'Copied to clipboard' : ''}
                    </span>
                  </button>
                )}
                {msg.content}
              </div>
              {/* Fade active only while the last assistant message is streaming */}
              {msg.role === 'assistant' && isStreaming && idx === messages.length - 1 && (
                <div
                  className={`absolute bottom-0 left-0 right-0 h-10 rounded-b-md pointer-events-none ${
                    isPrivate
                      ? 'bg-[linear-gradient(to_bottom,transparent,color-mix(in_oklab,var(--muted)_50%,var(--background)))]'
                      : 'bg-[linear-gradient(to_bottom,transparent,var(--card))]'
                  }`}
                />
              )}
            </div>
          ))}
          <div
            className={`ml-5 min-h-5 flex items-center ${
              !loading && !isStreaming && !error ? 'invisible' : ''
            }`}
          >
            <div role="status" aria-live="polite" className="flex items-center">
              {loading && (
                <>
                  <div className="waiting" aria-hidden="true" />
                  <span className="sr-only">Sending message…</span>
                </>
              )}
              {isSummarizing && (
                <>
                  <div className="summarizing" aria-hidden="true" />
                  <span className="sr-only">Summarizing conversation…</span>
                </>
              )}
              {isReasoning && (
                <>
                  <div className="thinking" aria-hidden="true" />
                  <span className="sr-only">Assistant is thinking…</span>
                </>
              )}
            </div>
            {error && (
              <p role="alert" className="italic text-destructive text-sm">
                {error}
              </p>
            )}
          </div>
          <div ref={bottomRef} />
        </div>

        <div
          className={`border-t p-4 flex items-center gap-2 sticky bottom-0 left-0 right-0 z-10 w-full ${
            isPrivate ? 'border-dashed border-muted-foreground/60' : 'border-border bg-card'
          }`}
        >
          <label htmlFor="chat-message-input" className="sr-only">
            Message
          </label>
          <input
            id="chat-message-input"
            className="flex-1 border border-border rounded px-3 py-2 text-sm bg-background text-foreground placeholder:text-muted-foreground"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && !loading && ready && handleSend()}
            placeholder={isPrivate ? 'Message privately…' : 'Type your message...'}
            disabled={loading || !ready}
          />
          <button
            onClick={handleSend}
            disabled={loading || !ready}
            className="bg-primary text-primary-foreground px-4 py-2 text-sm uppercase rounded-md hover:opacity-90 transition"
          >
            {loading ? 'Wait...' : 'Send'}
          </button>
        </div>
      </div>

      <p className="text-xs text-muted-foreground text-center mt-2">
        Demo — limited to {dailyLimit} messages/day per visitor.
      </p>
    </main>
  );
}
