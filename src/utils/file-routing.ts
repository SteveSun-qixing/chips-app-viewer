export type ViewerFileKind = 'card' | 'box' | 'unsupported';

export function detectViewerFileKind(filePath: string): ViewerFileKind {
  const normalized = filePath.trim().toLowerCase();

  if (normalized.endsWith('.card')) {
    return 'card';
  }

  if (normalized.endsWith('.box')) {
    return 'box';
  }

  return 'unsupported';
}

export function getFileNameFromPath(filePath: string): string {
  const segments = filePath.split(/[/\\]/);
  const fileName = segments[segments.length - 1];
  return fileName && fileName.length > 0 ? fileName : filePath;
}

export function getNativeDroppedFilePath(file: File): string | null {
  const candidate = (file as File & { path?: unknown }).path;
  if (typeof candidate === 'string' && candidate.trim().length > 0) {
    return candidate;
  }

  return null;
}
