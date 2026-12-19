import ConsentGate from '@/components/ConsentGate';
import SummaryTabs from '@/components/SummaryTabs';
import { SUMMARIZE_DAILY_LIMIT, SUMMARIZE_HUGGINGFACE_DAILY_LIMIT } from '@/lib/consts';

export default function SummarizerPage() {
  return (
    <ConsentGate>
      <main id="main-content" tabIndex={-1} className="flex-1 py-8 px-4 md:px-8 outline-none">
        <div className="max-w-4xl mx-auto space-y-12">
          <div className="space-y-4">
            <h1 className="text-3xl font-bold">
              <span className="text-hot" aria-hidden="true">
                &gt;
              </span>{' '}
              AI Text Summarizer
            </h1>
            <p className="text-muted-foreground leading-relaxed max-w-prose">
              Paste your content below and get either a short summary or bullet points using
              advanced AI models. Pick the summary type below.
            </p>
          </div>

          <SummaryTabs
            openaiDailyLimit={SUMMARIZE_DAILY_LIMIT}
            huggingfaceDailyLimit={SUMMARIZE_HUGGINGFACE_DAILY_LIMIT}
          />
        </div>
      </main>
    </ConsentGate>
  );
}
