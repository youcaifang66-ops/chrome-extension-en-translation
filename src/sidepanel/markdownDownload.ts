import type { LatestTranslation } from '../shared';

const INVALID_FILENAME_CHARACTERS = /[<>:"/\\|?*]/g;
const FALLBACK_FILENAME = 'translated-article.md';

export function createMarkdownFilename(title: string): string {
  const normalizedTitle = title
    .normalize('NFKC')
    .split('')
    .filter((character) => (character.codePointAt(0) ?? 0) >= 32)
    .join('')
    .replace(INVALID_FILENAME_CHARACTERS, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/g, '');

  return normalizedTitle ? `${normalizedTitle}.md` : FALLBACK_FILENAME;
}

export function createMarkdownBlob(markdown: string): Blob {
  return new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
}

export function downloadLatestTranslation(result: LatestTranslation): void {
  const downloadUrl = URL.createObjectURL(createMarkdownBlob(result.translatedMarkdown));
  const anchor = document.createElement('a');
  anchor.href = downloadUrl;
  anchor.download = createMarkdownFilename(result.title);
  anchor.style.display = 'none';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 0);
}
