import ConsentGate from '@/components/ConsentGate';
import ImageCaptioner from '@/components/caption/ImageCaptioner';
import {
  CAPTION_HUGGINGFACE_DAILY_LIMIT,
  CAPTION_HUGGINGFACE_PAUSED,
  CAPTION_OPENAI_DAILY_LIMIT,
} from '@/lib/consts';

export default function ImageCaptionPage() {
  return (
    <ConsentGate>
      <main
        id="main-content"
        tabIndex={-1}
        className="bg-background text-foreground flex-1 py-16 px-4 md:px-8 outline-none"
      >
        <div className="max-w-6xl mx-auto space-y-12">
          <div className="space-y-4">
            <h1 className="text-4xl font-bold uppercase tracking-tight text-foreground">
              Image Caption Generator
            </h1>
            <p className="text-muted-foreground leading-relaxed max-w-prose">
              Upload one image and caption it three ways at once: with OpenAI, with an open-weights
              vision model hosted on Hugging Face, and with a small model that runs in your own
              browser. Each panel runs on its own, so you can compare the results, speed and
              tradeoffs.
            </p>
          </div>

          <ImageCaptioner
            limits={{
              openai: CAPTION_OPENAI_DAILY_LIMIT,
              huggingface: CAPTION_HUGGINGFACE_DAILY_LIMIT,
            }}
            huggingfacePaused={CAPTION_HUGGINGFACE_PAUSED}
          />
        </div>
      </main>
    </ConsentGate>
  );
}
