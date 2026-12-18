import ProviderPanel from '@/components/ProviderPanel';
import type { useLocalCaptioner } from '@/lib/caption/use-local-captioner';
import {
  LOCAL_MODEL_ID,
  LOCAL_MODEL_PAGE_URL,
  LOCAL_MODEL_SIZE_MB,
  LOCAL_RUNTIME_HOST,
} from '@/lib/caption/local-protocol';
import type { ProviderRun } from '@/lib/use-provider-run';

type Props = {
  captioner: ReturnType<typeof useLocalCaptioner>;
  run: ProviderRun<string>;
  hasImage: boolean;
};

export default function LocalCaptionPanel({ captioner, run, hasImage }: Props) {
  const { phase, progress, error, download } = captioner;
  const percent = Math.round(progress * 100);

  const setup =
    phase === 'ready' ? undefined : (
      <div className="space-y-3 text-sm">
        <p className="text-muted-foreground leading-relaxed">
          This runs a small AI model entirely in your browser. Downloading it fetches about{' '}
          {LOCAL_MODEL_SIZE_MB} MB once and your browser keeps it for next time. Your image never
          leaves this device for this panel.
        </p>
        <p className="text-xs text-muted-foreground leading-relaxed">
          Downloads from huggingface.co (model{' '}
          <a
            href={LOCAL_MODEL_PAGE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2 hover:text-foreground"
          >
            {LOCAL_MODEL_ID}
          </a>
          ) and {LOCAL_RUNTIME_HOST} (the runtime). Both see your IP address, as with any download.
        </p>

        {phase === 'unsupported' && (
          <p className="text-destructive">
            This browser can&apos;t run the on-device model (it needs Web Workers and WebAssembly).
          </p>
        )}
        {phase === 'error' && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}

        {phase === 'downloading' ? (
          <div className="space-y-1">
            <progress
              value={percent}
              max={100}
              aria-label="Model download progress"
              className="w-full accent-primary"
            />
            <p aria-live="polite" className="text-xs text-muted-foreground">
              Downloading model… <span aria-hidden="true">{percent}%</span>
            </p>
          </div>
        ) : (
          <button
            onClick={download}
            disabled={phase === 'unsupported'}
            className="border border-border text-foreground px-4 py-2 rounded uppercase text-xs tracking-wide hover:bg-muted transition disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {phase === 'error' ? 'Try again' : `Download model (${LOCAL_MODEL_SIZE_MB} MB)`}
          </button>
        )}
      </div>
    );

  return (
    <>
      <ProviderPanel
        title="On your device"
        description="Browser · WebAssembly · nothing is uploaded"
        runLabel="Caption on this device"
        busyLabel="Captioning…"
        status={run.status}
        onRun={run.run}
        disabled={!hasImage}
        disabledReason="Choose an image first."
        error={run.error}
        durationMs={run.durationMs}
        setup={setup}
      >
        {run.result}
      </ProviderPanel>
      {/* Always rendered so assistive tech registers it before the text changes. */}
      <p role="status" className="sr-only">
        {phase === 'ready' ? 'Model ready. You can caption the image now.' : ''}
      </p>
    </>
  );
}
