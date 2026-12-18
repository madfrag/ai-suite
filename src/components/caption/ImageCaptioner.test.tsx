import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const { downscaleImage, postCaption, local } = vi.hoisted(() => ({
  downscaleImage: vi.fn(),
  postCaption: vi.fn(),
  local: {
    phase: 'not-downloaded' as const,
    progress: 0,
    error: '',
    download: vi.fn(),
    caption: vi.fn(),
  },
}));

vi.mock('@/lib/caption/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/caption/client')>()),
  downscaleImage,
  postCaption,
}));
vi.mock('@/lib/caption/use-local-captioner', () => ({ useLocalCaptioner: () => local }));

import { UnreadableImageError } from '@/lib/caption/client';
import ImageCaptioner from './ImageCaptioner';

const limits = { openai: 15, huggingface: 10 };
const pick = (name = 'a.jpg') =>
  fireEvent.change(screen.getByLabelText(/choose an image/i), {
    target: { files: [new File(['x'], name, { type: 'image/jpeg' })] },
  });
const openaiButton = () => screen.getByRole('button', { name: /caption with openai/i });
const hfButton = () => screen.getByRole('button', { name: /caption with hugging face/i });

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

beforeEach(() => {
  vi.clearAllMocks();
  URL.createObjectURL = vi.fn(() => 'blob:preview');
  URL.revokeObjectURL = vi.fn();
  downscaleImage.mockResolvedValue(new Blob(['small'], { type: 'image/jpeg' }));
});

describe('ImageCaptioner', () => {
  it('keeps the server run buttons disabled until an image is chosen', async () => {
    render(<ImageCaptioner limits={limits} huggingfacePaused={false} />);
    expect(openaiButton()).toBeDisabled();
    expect(hfButton()).toBeDisabled();

    pick();
    await waitFor(() => expect(openaiButton()).toBeEnabled());
    expect(hfButton()).toBeEnabled();
  });

  it('captions with OpenAI using the shared downscaled image and chosen style', async () => {
    postCaption.mockResolvedValue({ ok: true, result: 'A dog on a couch.', remaining: 14 });
    render(<ImageCaptioner limits={limits} huggingfacePaused={false} />);
    pick();
    await waitFor(() => expect(openaiButton()).toBeEnabled());

    fireEvent.change(screen.getByLabelText(/caption style/i), { target: { value: 'social' } });
    fireEvent.click(openaiButton());

    expect(await screen.findByText('A dog on a couch.')).toBeInTheDocument();
    expect(postCaption).toHaveBeenCalledWith('openai', expect.any(Blob), 'social');
    expect(screen.getByText('14 of 15 left today')).toBeInTheDocument();
  });

  it('runs the panels independently: one failing does not affect another', async () => {
    postCaption.mockImplementation(async (provider: string) =>
      provider === 'openai'
        ? { ok: true, result: 'openai caption', remaining: 14 }
        : { ok: false, error: 'Hugging Face is rate-limiting requests right now.', remaining: 9 }
    );
    render(<ImageCaptioner limits={limits} huggingfacePaused={false} />);
    pick();
    await waitFor(() => expect(openaiButton()).toBeEnabled());

    fireEvent.click(openaiButton());
    fireEvent.click(hfButton());

    expect(await screen.findByText('openai caption')).toBeInTheDocument();
    expect(await screen.findByText(/rate-limiting requests/)).toBeInTheDocument();
    expect(screen.getByText('9 of 10 left today')).toBeInTheDocument();
  });

  it('clears every panel when a new image is chosen, and ignores a stale in-flight caption', async () => {
    const stale = deferred<{ ok: true; result: string; remaining: number }>();
    postCaption
      .mockResolvedValueOnce({ ok: true, result: 'caption for image one', remaining: 14 })
      .mockReturnValueOnce(stale.promise);
    render(<ImageCaptioner limits={limits} huggingfacePaused={false} />);
    pick('one.jpg');
    await waitFor(() => expect(openaiButton()).toBeEnabled());

    fireEvent.click(openaiButton());
    expect(await screen.findByText('caption for image one')).toBeInTheDocument();

    fireEvent.click(hfButton()); // still in flight...
    pick('two.jpg'); // ...when the visitor picks another image
    await waitFor(() =>
      expect(screen.queryByText('caption for image one')).not.toBeInTheDocument()
    );

    stale.resolve({ ok: true, result: 'stale caption for image one', remaining: 9 });
    await Promise.resolve();
    expect(screen.queryByText('stale caption for image one')).not.toBeInTheDocument();
  });

  it('shows a clear message when the browser cannot read the image (e.g. HEIC)', async () => {
    downscaleImage.mockRejectedValue(
      new UnreadableImageError("Your browser can't read this image.")
    );
    render(<ImageCaptioner limits={limits} huggingfacePaused={false} />);
    pick('photo.heic');

    expect(await screen.findByText(/can't read this image/i)).toBeInTheDocument();
    expect(openaiButton()).toBeDisabled();
  });

  it('disables the Hugging Face panel and explains why when it is paused', async () => {
    render(<ImageCaptioner limits={limits} huggingfacePaused />);
    pick();
    await waitFor(() => expect(openaiButton()).toBeEnabled());

    expect(hfButton()).toBeDisabled();
    expect(screen.getByText(/paused/i)).toBeInTheDocument();
  });

  it('offers the local model as an explicit download with an honest explanation', () => {
    render(<ImageCaptioner limits={limits} huggingfacePaused={false} />);
    expect(screen.getByRole('button', { name: /download model/i })).toBeInTheDocument();
    expect(screen.getByText(/fetches about 246 MB once/i)).toBeInTheDocument();
    expect(screen.getByText(/never leaves this device/i)).toBeInTheDocument();
  });
});
