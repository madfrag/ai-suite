'use client';

import { ButtonLink } from '@/components/term/Button';
import { Window } from '@/components/term/Window';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';

export default function Home() {
  return (
    <main id="main-content" tabIndex={-1} className="flex-1 outline-none">
      <section className="max-w-6xl mx-auto px-4 pt-12 pb-10 space-y-6">
        <h1 className="text-[clamp(2rem,7vw,3.75rem)] font-bold leading-tight">
          <span className="text-hot" aria-hidden="true">
            &gt;
          </span>{' '}
          AI Tool Suite
          <span className="t-cursor ml-2" aria-hidden="true" />
        </h1>
        <p className="text-muted-foreground leading-relaxed max-w-prose">
          Experiments with different AI providers: OpenAI, Hugging Face, Groq and a small model that
          runs in your browser. Not a product: each tool is a small test of what a model does well,
          how fast it is and where it falls short.
        </p>
        <ButtonLink href="/summarizer" variant="primary">
          Start Exploring
        </ButtonLink>
      </section>

      <section
        aria-label="Tools"
        className="max-w-6xl mx-auto px-4 pt-6 pb-16 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-12"
      >
        {tools.map((tool) =>
          tool.available ? (
            <Window key={tool.title} title={tool.title} className="flex flex-col gap-4">
              <p className="text-sm leading-relaxed">{tool.description}</p>
              <div className="mt-auto flex flex-wrap items-center gap-3">
                <ButtonLink href={tool.link} variant="primary" size="sm">
                  Try Now<span className="sr-only">: {tool.title}</span>
                </ButtonLink>
                {tool.howItWorks && (
                  <Dialog>
                    <DialogTrigger className="t-btn t-btn-sm">How it works</DialogTrigger>
                    <DialogContent>
                      <DialogHeader>
                        <DialogTitle>{tool.title}</DialogTitle>
                        <DialogDescription className="sr-only">
                          Implementation details for {tool.title}
                        </DialogDescription>
                      </DialogHeader>
                      <ul className="t-prose space-y-2 text-sm list-disc pl-5">
                        {tool.howItWorks.map((point) => (
                          <li key={point}>{point}</li>
                        ))}
                      </ul>
                    </DialogContent>
                  </Dialog>
                )}
              </div>
            </Window>
          ) : (
            <Window
              key={tool.title}
              title={tool.title}
              flat
              className="flex flex-col gap-4 opacity-60"
              aria-disabled="true"
            >
              <p className="text-sm leading-relaxed">{tool.description}</p>
              <span className="t-badge mt-auto self-start">Coming Soon</span>
            </Window>
          )
        )}
      </section>
    </main>
  );
}

const tools = [
  {
    title: 'Text Summarizer',
    description:
      'Paste long articles and get concise summaries powered by OpenAI and Hugging Face.',
    link: '/summarizer',
    available: true,
    howItWorks: [
      'Pick a provider: OpenAI (GPT) for a 5-bullet-point summary, or Hugging Face (BART) for a short abstractive summary.',
      'Long input is trimmed before it reaches Hugging Face, since bart-large-cnn has a hard 1024-token context window.',
      'Both providers are rate-limited per visitor per day.',
      'Summaries can be saved in your browser and revisited later from the "Previous Summaries" panel.',
    ],
  },
  {
    title: 'Resume Analyzer',
    description: 'Upload your resume and receive detailed feedback and optimization tips.',
    link: '/resume-analyzer',
    available: false,
  },
  {
    title: 'AI Chatbot',
    description: 'Streaming chat with persistent sessions and rolling context compression.',
    link: '/chatbot',
    available: true,
    howItWorks: [
      'Responses stream token-by-token from OpenAI over a single request, so replies render as they’re generated.',
      'Sessions are saved in your browser, so a conversation can be closed and picked back up later.',
      'Once a session passes 5 messages, the last 5 stay verbatim and everything older gets compressed into a running AI-generated summary instead of being sent in full.',
      'That summary auto-refreshes every 5 messages, keeping the prompt small without the model losing earlier context.',
    ],
  },
  {
    title: 'Image Caption Generator',
    description:
      'Upload an image and compare captions from OpenAI, an open-weights model on Groq, and a model running in your browser.',
    link: '/image-caption',
    available: true,
    howItWorks: [
      "Upload one image and run up to three captioners side by side: OpenAI vision, an open-weights vision model on Groq's free plan, and a small model that runs in your browser. Each has its own button and result.",
      'The browser model downloads only when you click (about 246 MB, cached afterwards) and runs in a Web Worker, so your image never leaves your device for that panel.',
      'Images are shrunk to 1024px before upload, processed in memory and never stored.',
      "Each server provider has its own per-visitor daily limit; the Groq panel also has a shared daily budget, because Groq's free plan caps the whole site, and a kill switch.",
    ],
  },
];
