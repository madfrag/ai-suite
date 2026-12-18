// app/api/chat/send/route.ts
// Stateless: the browser sends its stored summary plus the messages that
// summary does not cover yet. Nothing here stores or logs their content.
import { NextResponse } from 'next/server';
import OpenAI from 'openai';
import { CHAT_DAILY_LIMIT, OPENAI_CHAT_MODEL, SYSTEM_PROMPT } from '@/lib/consts';
import { RECENT_WINDOW, shouldRefreshSummary } from '@/lib/chatbot/summarize';
import { parseChatMessages, parseSummary } from '@/lib/chatbot/payload';
import type { ChatTurn } from '@/lib/chatbot/context';
import { checkRateLimit, getClientIp, unavailableResponse } from '@/lib/rate-limit';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY! });

async function summarizeMessages(previousSummary: string | null, messages: ChatTurn[]) {
  const transcript = messages.map((m) => `${m.role}: ${m.content}`).join('\n');
  const previous = previousSummary ? `Previous summary:\n${previousSummary}\n\n` : '';
  const response = await openai.responses.create({
    model: OPENAI_CHAT_MODEL,
    input: `Summarize the following conversation concisely, keeping the key facts and context needed to continue it naturally. Fold the previous summary, if any, into the new one.\n\n${previous}${transcript}`,
  });

  return response.output_text;
}

export async function POST(req: Request) {
  const rateLimit = await checkRateLimit({
    ipAddress: getClientIp(req),
    endpoint: 'chat',
    limit: CHAT_DAILY_LIMIT,
  });

  if (rateLimit.status === 'unavailable') return unavailableResponse();
  if (rateLimit.status === 'limited') {
    return NextResponse.json(
      { error: `Daily message limit reached (${CHAT_DAILY_LIMIT}/day). Try again tomorrow.` },
      { status: 429 }
    );
  }

  const body = await req.json().catch(() => null);
  const messages = parseChatMessages(body?.messages);
  const storedSummary = parseSummary(body?.summary);
  if (!messages || storedSummary === undefined) {
    return NextResponse.json({ error: 'Invalid chat payload.' }, { status: 400 });
  }

  const enc = new TextEncoder();
  const send = (controller: ReadableStreamDefaultController, event: unknown) =>
    controller.enqueue(enc.encode(JSON.stringify(event) + '\n'));

  const stream = new ReadableStream({
    async start(controller) {
      let summary = storedSummary;
      let contextMessages = messages;

      if (shouldRefreshSummary(messages.length)) {
        send(controller, { type: 'summary.started' });
        const toFold = messages.slice(0, -RECENT_WINDOW);
        try {
          summary = await summarizeMessages(storedSummary, toFold);
          contextMessages = messages.slice(-RECENT_WINDOW);
          send(controller, { type: 'summary.completed', summary, covered: toFold.length });
        } catch (err) {
          console.error(
            'Failed to summarize chat session:',
            err instanceof Error ? err.name : 'unknown error'
          );
          send(controller, { type: 'summary.completed' });
        }
      }

      const response = await openai.responses.create({
        model: OPENAI_CHAT_MODEL,
        input: [
          { role: 'system', content: SYSTEM_PROMPT ?? '' },
          ...(summary
            ? [
                {
                  role: 'system' as const,
                  content: `Summary of the earlier conversation:\n${summary}`,
                },
              ]
            : []),
          ...contextMessages.map((m) => ({ role: m.role, content: m.content })),
        ],
        stream: true,
      });

      // Forward every raw event; the browser saves the answer on completion.
      for await (const event of response) send(controller, event);

      controller.close();
    },
  });

  return new Response(stream, {
    headers: { 'Content-Type': 'application/x-ndjson' },
  });
}
