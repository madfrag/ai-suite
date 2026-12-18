import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import type { RunOutcome } from '@/lib/use-provider-run';
import { LocalCaptionerClient, type ClientEvent } from './local-captioner-client';

export type LocalPhase = 'unsupported' | 'not-downloaded' | 'downloading' | 'ready' | 'error';

type LoadState = {
  phase: Exclude<LocalPhase, 'unsupported'>;
  progress: number;
  error: string;
};

const INITIAL: LoadState = { phase: 'not-downloaded', progress: 0, error: '' };

const subscribe = () => () => {};
const isSupported = () => typeof Worker !== 'undefined' && typeof WebAssembly !== 'undefined';

function reduce(prev: LoadState, event: ClientEvent): LoadState {
  switch (event.type) {
    case 'progress':
      return { ...prev, progress: event.progress };
    case 'ready':
      return { phase: 'ready', progress: 1, error: '' };
    case 'error':
      return { ...INITIAL, phase: 'error', error: event.message };
  }
}

export function useLocalCaptioner() {
  // Server and first client render agree on "supported"; the real answer applies right after.
  const supported = useSyncExternalStore(subscribe, isSupported, () => true);
  const [state, setState] = useState<LoadState>(INITIAL);
  const [client] = useState(
    () => new LocalCaptionerClient((event) => setState((prev) => reduce(prev, event)))
  );

  useEffect(() => () => client.dispose(), [client]);

  const download = useCallback(() => {
    setState({ ...INITIAL, phase: 'downloading' });
    client.load();
  }, [client]);

  const caption = useCallback(
    (image: Blob): Promise<RunOutcome<string>> => client.caption(image),
    [client]
  );

  return {
    phase: (supported ? state.phase : 'unsupported') as LocalPhase,
    progress: state.progress,
    error: state.error,
    download,
    caption,
  };
}
