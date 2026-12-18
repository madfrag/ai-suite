'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import ProviderPanel from '@/components/ProviderPanel';
import LocalCaptionPanel from '@/components/caption/LocalCaptionPanel';
import { downscaleImage, postCaption } from '@/lib/caption/client';
import {
  CAPTION_STYLES,
  CAPTION_STYLE_LABEL,
  DEFAULT_CAPTION_STYLE,
  type CaptionStyle,
} from '@/lib/caption/styles';
import { useLocalCaptioner } from '@/lib/caption/use-local-captioner';
import { useProviderRun } from '@/lib/use-provider-run';

type Props = {
  limits: { openai: number; huggingface: number };
  huggingfacePaused: boolean;
};

const NO_IMAGE = { ok: false, error: 'Choose an image first.' } as const;

export default function ImageCaptioner({ limits, huggingfacePaused }: Props) {
  const [image, setImage] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [prepError, setPrepError] = useState('');
  const [style, setStyle] = useState<CaptionStyle>(DEFAULT_CAPTION_STYLE);
  const [dragging, setDragging] = useState(false);
  const selection = useRef(0);

  const local = useLocalCaptioner();
  const { caption: captionLocally } = local;

  const openai = useProviderRun<string>(
    useCallback(
      async () => (image ? postCaption('openai', image, style) : NO_IMAGE),
      [image, style]
    )
  );
  const huggingface = useProviderRun<string>(
    useCallback(
      async () => (image ? postCaption('huggingface', image, style) : NO_IMAGE),
      [image, style]
    )
  );
  const onDevice = useProviderRun<string>(
    useCallback(async () => (image ? captionLocally(image) : NO_IMAGE), [image, captionLocally])
  );

  // Revokes the previous preview URL when it changes, and the last one on unmount.
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview]
  );

  async function selectFile(file: File | undefined) {
    if (!file) return;
    const mine = ++selection.current;

    // A new image invalidates every panel, including requests still in flight.
    openai.reset();
    huggingface.reset();
    onDevice.reset();
    setPrepError('');
    setImage(null);
    setPreview(null);

    try {
      const blob = await downscaleImage(file);
      if (mine !== selection.current) return;
      setImage(blob);
      setPreview(URL.createObjectURL(blob));
    } catch (err) {
      if (mine !== selection.current) return;
      setPrepError(err instanceof Error ? err.message : 'This image could not be read.');
    }
  }

  return (
    <div className="space-y-8">
      <div className="grid gap-6 md:grid-cols-[2fr_1fr] items-start">
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            void selectFile(e.dataTransfer.files[0]);
          }}
          className={`flex min-h-48 cursor-pointer flex-col items-center justify-center gap-2 border-2 border-dashed p-6 text-center transition focus-within:ring-2 focus-within:ring-ring ${
            dragging ? 'border-primary bg-muted' : 'border-border bg-card'
          }`}
        >
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element -- a local blob URL, not optimizable
            <img src={preview} alt="Selected image preview" className="max-h-64 object-contain" />
          ) : (
            <span className="text-muted-foreground">
              Drop an image here, or click to choose one
            </span>
          )}
          <span className="text-sm font-medium">Choose an image</span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            onChange={(e) => {
              void selectFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </label>

        <div className="space-y-2">
          <label htmlFor="caption-style" className="block text-sm font-medium">
            Caption style
          </label>
          <select
            id="caption-style"
            value={style}
            onChange={(e) => setStyle(e.target.value as CaptionStyle)}
            className="w-full border border-border bg-background px-3 py-2 rounded"
          >
            {CAPTION_STYLES.map((value) => (
              <option key={value} value={value}>
                {CAPTION_STYLE_LABEL[value]}
              </option>
            ))}
          </select>
          <p className="text-xs text-muted-foreground">
            Applies to the OpenAI and Hugging Face panels. Images are shrunk to 1024px, processed in
            memory and never stored.
          </p>
        </div>
      </div>

      {prepError && (
        <p role="alert" className="text-sm text-destructive">
          {prepError}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <ProviderPanel
          title="OpenAI"
          description="Server · OpenAI vision model"
          runLabel="Caption with OpenAI"
          busyLabel="Captioning…"
          status={openai.status}
          onRun={openai.run}
          disabled={!image}
          disabledReason="Choose an image first."
          limit={{ remaining: openai.remaining, total: limits.openai }}
          error={openai.error}
          durationMs={openai.durationMs}
        >
          {openai.result}
        </ProviderPanel>

        <ProviderPanel
          title="Hugging Face"
          description="Server · open-weights vision model via Hugging Face"
          runLabel="Caption with Hugging Face"
          busyLabel="Captioning…"
          status={huggingface.status}
          onRun={huggingface.run}
          disabled={!image || huggingfacePaused}
          disabledReason={
            huggingfacePaused
              ? 'This captioner is paused right now (it is billed per request).'
              : 'Choose an image first.'
          }
          limit={{ remaining: huggingface.remaining, total: limits.huggingface }}
          error={huggingface.error}
          durationMs={huggingface.durationMs}
        >
          {huggingface.result}
        </ProviderPanel>

        <LocalCaptionPanel captioner={local} run={onDevice} hasImage={!!image} />
      </div>
    </div>
  );
}
