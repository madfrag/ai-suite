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
import { Button } from '@/components/term/Button';
import { Checkbox } from '@/components/term/Checkbox';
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

/** dd.mm, as a file panel shows dates. */
function formatDay(timestamp: number) {
  const d = new Date(timestamp);
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}`;
}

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
      className="max-w-5xl mx-auto pb-3 pt-4 px-4 t-app-h min-h-96 flex-none flex flex-col w-full outline-none"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 mb-3">
        <h1 className="text-2xl font-bold flex items-center gap-3">
          <span>
            <span className="text-hot" aria-hidden="true">
              &gt;
            </span>{' '}
            AI Chatbot
          </span>
          {isPrivate && <span className="t-badge font-normal">Private</span>}
        </h1>
        <div className="flex items-center gap-3">
          {/* The checkbox stays rightmost so it doesn't shift when the button label changes width */}
          <Button
            size="sm"
            onClick={() => {
              if (!isPrivate) return router.push('/chatbot/' + crypto.randomUUID());
              setMessages([]);
              // The summary belongs to the cleared conversation.
              unsavedSummary.current = { summary: null, summarizedCount: 0 };
            }}
          >
            {isPrivate ? 'Clear chat' : 'New Chat'}
          </Button>
          <Checkbox
            id="private-mode"
            className="text-sm"
            label="Private mode"
            checked={isPrivate}
            onChange={(e) => handlePrivateChange(e.target.checked)}
            disabled={loading || isStreaming}
          />
        </div>
      </div>

      {!isPrivate && (
        <Accordion
          type="single"
          collapsible
          className="relative mb-4 w-full"
          onValueChange={(value) => setIsOpen(!!value)}
        >
          <AccordionItem value="history">
            <AccordionTrigger className="w-full min-h-10 px-3 flex items-center justify-between text-sm border border-frame cursor-pointer hover:bg-muted data-[state=open]:bg-sel data-[state=open]:text-sel-foreground">
              <span>Previous Chat Sessions</span>
              <span aria-hidden="true">{isOpen ? '[-]' : '[+]'}</span>
            </AccordionTrigger>
            {/* Overlays the chat instead of pushing it down: the page is fixed-height,
                so an in-flow list would squeeze the messages. */}
            <AccordionContent className="t-win t-win-single absolute! inset-x-0 top-full z-20 mt-1 p-2! max-h-[min(18.75rem,45dvh)] overflow-y-auto">
              {sessions === undefined && (
                <p className="text-sm text-muted-foreground p-2">Loading…</p>
              )}
              {sessions?.length === 0 && (
                <p className="text-sm text-muted-foreground p-2">No previous chats found.</p>
              )}
              {!!sessions?.length && (
                <table className="t-panel">
                  <thead>
                    <tr>
                      <th>Title</th>
                      <th className="text-right">Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sessions.map((session) => (
                      <tr
                        key={session.id}
                        aria-current={session.id === chatSessionId ? 'true' : undefined}
                      >
                        <td className="max-w-0 w-full">
                          <Link href={`/chatbot/${session.id}`} className="truncate">
                            {session.title}
                          </Link>
                        </td>
                        <td className="text-right whitespace-nowrap">
                          {formatDay(session.updatedAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      )}

      <div
        className={`flex-1 min-h-0 flex flex-col bg-card text-card-foreground border-frame ${
          isPrivate ? 'border border-dashed' : 'border-[3px] border-double'
        }`}
      >
        <div
          role="log"
          aria-label="Chat messages"
          aria-live="polite"
          className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4 flex flex-col"
        >
          {isPrivate && messages.length === 0 && (
            <div role="note" className="m-auto max-w-md text-center flex flex-col gap-2">
              <p className="font-bold">Private chat. Not saved, even in this browser.</p>
              <p className="text-sm text-muted-foreground">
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
          {messages.map((msg, idx) => {
            const streamingThis = isStreaming && idx === messages.length - 1;
            return (
              <div key={idx} className="grid grid-cols-[4.5ch_1fr] gap-x-2 text-sm">
                <span
                  className={`font-bold ${msg.role === 'user' ? 'text-hot' : 'text-muted-foreground'}`}
                >
                  {msg.role === 'user' ? 'you>' : 'ai>'}
                </span>
                <div className="whitespace-pre-wrap min-w-0 break-words">
                  {msg.content}
                  {streamingThis && msg.role === 'assistant' && (
                    <span className="t-cursor ml-0.5" aria-hidden="true" />
                  )}
                </div>
                {!streamingThis && (
                  <div className="col-start-2">
                    <Button
                      size="sm"
                      variant="quiet"
                      className="min-h-7! text-xs!"
                      onClick={() => handleCopy(msg.content, idx)}
                      aria-label="Copy message"
                    >
                      {copiedIdx === idx ? 'copied' : 'copy'}
                      <span role="status" className="sr-only">
                        {copiedIdx === idx ? 'Copied to clipboard' : ''}
                      </span>
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
          <div
            className={`min-h-5 text-sm ${!loading && !isStreaming && !error ? 'invisible' : ''}`}
          >
            <div role="status" aria-live="polite" className="text-muted-foreground">
              {loading && (
                <p>
                  <span className="t-spinner" aria-hidden="true" /> Sending message…
                </p>
              )}
              {isSummarizing && (
                <p>
                  <span className="t-spinner" aria-hidden="true" /> Summarizing conversation…
                </p>
              )}
              {isReasoning && (
                <p>
                  <span className="t-spinner" aria-hidden="true" /> Assistant is thinking…
                </p>
              )}
            </div>
            {error && (
              <p role="alert" className="t-win t-win-error t-win-flat p-3!">
                {error}
              </p>
            )}
          </div>
          <div ref={bottomRef} />
        </div>

        <div
          className={`border-t p-3 flex items-center gap-2 border-frame ${isPrivate ? 'border-dashed' : ''}`}
        >
          <span className="text-hot font-bold" aria-hidden="true">
            &gt;
          </span>
          <label htmlFor="chat-message-input" className="sr-only">
            Message
          </label>
          <input
            id="chat-message-input"
            className="t-input flex-1"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && !loading && ready && handleSend()}
            placeholder={isPrivate ? 'Message privately…' : 'Type your message...'}
            disabled={loading || !ready}
          />
          <Button variant="primary" onClick={handleSend} disabled={loading || !ready}>
            {loading ? 'Wait...' : 'Send'}
          </Button>
        </div>
      </div>

      <p className="text-xs text-muted-foreground text-center mt-2">
        Demo — limited to {dailyLimit} messages/day per visitor.
      </p>
    </main>
  );
}
