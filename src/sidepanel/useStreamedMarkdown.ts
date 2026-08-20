import { useEffect, useRef, useState } from 'react';

export const STREAM_INTERVAL_MS = 40;
export const STREAM_CHARS_PER_TICK = 8;

export function appendMarkdownChunk(
  displayedMarkdown: string,
  targetMarkdown: string,
  charactersPerTick: number = STREAM_CHARS_PER_TICK,
): string {
  if (!targetMarkdown.startsWith(displayedMarkdown)) {
    return targetMarkdown;
  }

  return targetMarkdown.slice(0, displayedMarkdown.length + charactersPerTick);
}

interface UseStreamedMarkdownOptions {
  isStreaming: boolean;
  markdown: string;
  streamKey: string;
}

export function useStreamedMarkdown({
  isStreaming,
  markdown,
  streamKey,
}: UseStreamedMarkdownOptions): string {
  const [displayedMarkdown, setDisplayedMarkdown] = useState(() => (isStreaming ? '' : markdown));
  const targetMarkdownRef = useRef(markdown);

  targetMarkdownRef.current = markdown;

  useEffect(() => {
    setDisplayedMarkdown(isStreaming ? '' : markdown);
  }, [streamKey]);

  useEffect(() => {
    if (!isStreaming) {
      setDisplayedMarkdown(markdown);
    }
  }, [isStreaming, markdown]);

  useEffect(() => {
    if (!isStreaming) {
      return undefined;
    }

    const intervalId = window.setInterval(() => {
      setDisplayedMarkdown((current) => appendMarkdownChunk(current, targetMarkdownRef.current));
    }, STREAM_INTERVAL_MS);

    return () => window.clearInterval(intervalId);
  }, [isStreaming]);

  return displayedMarkdown;
}
