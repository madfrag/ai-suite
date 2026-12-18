'use client';

import Link from 'next/link';
import { FileText, FileSearch, Bot, Image as ImageIcon } from 'lucide-react';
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
    <main
      id="main-content"
      tabIndex={-1}
      className="bg-background text-foreground flex-1 font-sans outline-none"
    >
      {/* Hero Section */}
      <section className="max-w-6xl mx-auto px-6 py-24 border-b border-border">
        <div className="grid md:grid-cols-2 items-center gap-12">
          <div>
            <h1 className="text-6xl font-bold uppercase tracking-tight leading-[1.1] mb-6">
              AI Tool Suite
            </h1>
            <p className="text-lg leading-relaxed text-muted-foreground max-w-prose mb-8">
              Explore powerful, no-nonsense AI tools for summarizing text, analyzing resumes, and
              more. Built for clarity and function.
            </p>
            <Link
              href="/summarizer"
              className="inline-block border border-foreground px-6 py-3 uppercase text-sm tracking-widest hover:bg-foreground hover:text-background transition"
            >
              Start Exploring
            </Link>
          </div>
          <div className="text-right hidden md:block">
            <p className="text-sm uppercase tracking-wide text-muted-foreground">
              Designed with grid systems & typographic discipline
            </p>
          </div>
        </div>
      </section>

      {/* Tools Grid */}
      <section className="max-w-6xl mx-auto px-6 py-20 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-12">
        {tools.map((tool) =>
          tool.available ? (
            <div
              key={tool.title}
              className="border-t-4 border-primary p-6 flex flex-col justify-between shadow-md hover:shadow-lg transition bg-card text-card-foreground"
            >
              <div className="mb-4 space-y-2">
                <tool.icon className="w-8 h-8 text-primary" aria-hidden="true" />
                <h2 className="text-xl font-bold uppercase tracking-wide">{tool.title}</h2>
                <p className="text-muted-foreground text-sm leading-relaxed">{tool.description}</p>
                {tool.howItWorks && (
                  <Dialog>
                    <DialogTrigger className="text-xs font-medium uppercase tracking-wide text-muted-foreground hover:text-foreground underline underline-offset-2 cursor-pointer">
                      How it works
                    </DialogTrigger>
                    <DialogContent>
                      <DialogHeader>
                        <DialogTitle>{tool.title}</DialogTitle>
                        <DialogDescription className="sr-only">
                          Implementation details for {tool.title}
                        </DialogDescription>
                      </DialogHeader>
                      <ul className="space-y-2 text-sm text-muted-foreground list-disc pl-5">
                        {tool.howItWorks.map((point) => (
                          <li key={point}>{point}</li>
                        ))}
                      </ul>
                    </DialogContent>
                  </Dialog>
                )}
              </div>
              <Link
                href={tool.link}
                className="mt-4 text-sm font-semibold uppercase tracking-wide border-t border-border pt-2 hover:underline"
              >
                Try Now →
              </Link>
            </div>
          ) : (
            <div
              key={tool.title}
              className="border-t-4 border-muted p-6 flex flex-col justify-between shadow-inner bg-muted text-muted-foreground cursor-not-allowed"
            >
              <div className="mb-4 space-y-2">
                <tool.icon
                  className="w-8 h-8 text-muted-foreground opacity-70"
                  aria-hidden="true"
                />
                <h2 className="text-xl font-bold uppercase tracking-wide line-through">
                  {tool.title}
                </h2>
                <p className="text-muted-foreground text-sm leading-relaxed">{tool.description}</p>
              </div>
              <span className="mt-4 text-sm font-semibold uppercase tracking-wide border-t border-border pt-2 text-muted-foreground cursor-not-allowed">
                Coming Soon
              </span>
            </div>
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
    icon: FileText,
    available: true,
    howItWorks: [
      'Pick a provider: OpenAI (GPT) for a 5-bullet-point summary, or Hugging Face (BART) for a short abstractive summary.',
      'Long input is trimmed before it reaches Hugging Face, since bart-large-cnn has a hard 1024-token context window.',
      'OpenAI requests are rate-limited per visitor per day; Hugging Face runs on a free-tier API with no app-side cap.',
      'Summaries can be saved to Supabase and revisited later from the "Previous Summaries" panel.',
    ],
  },
  {
    title: 'Resume Analyzer',
    description: 'Upload your resume and receive detailed feedback and optimization tips.',
    link: '/resume-analyzer',
    icon: FileSearch,
    available: false,
  },
  {
    title: 'AI Chatbot',
    description: 'Streaming chat with persistent sessions and rolling context compression.',
    link: '/chatbot',
    icon: Bot,
    available: true,
    howItWorks: [
      'Responses stream token-by-token from OpenAI over a single request, so replies render as they’re generated.',
      'Sessions persist in Supabase, so a conversation can be closed and picked back up later.',
      'Once a session passes 5 messages, the last 5 stay verbatim and everything older gets compressed into a running AI-generated summary instead of being sent in full.',
      'That summary auto-refreshes every 5 messages, keeping the prompt small without the model losing earlier context.',
    ],
  },
  {
    title: 'Image Caption Generator',
    description:
      'Upload an image and compare captions from OpenAI, an open-weights model on Hugging Face, and a model running in your browser.',
    link: '/image-caption',
    icon: ImageIcon,
    available: true,
    howItWorks: [
      'Upload one image and run up to three captioners side by side: OpenAI vision, an open-weights vision model hosted on Hugging Face, and a small model that runs in your browser. Each has its own button and result.',
      'The browser model downloads only when you click (about 246 MB, cached afterwards) and runs in a Web Worker, so your image never leaves your device for that panel.',
      'Images are shrunk to 1024px before upload, processed in memory and never stored.',
      'Each server provider has its own per-visitor daily limit; the Hugging Face panel also has a shared daily budget and a kill switch because it is billed per request.',
    ],
  },
];
