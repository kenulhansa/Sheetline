import type { AIFeatureAction } from '../services/aiFeatures';

export const DEFAULT_DOCUMENT_TITLE = 'Sheetline — Digital Worksheet Reconstruction';

const AI_ACTION_EXPORT_PREFIX: Record<AIFeatureAction, string> = {
  revision_notes: 'note',
  explain_solve: 'summary',
  mistake_check: 'mistakes',
};

export function sanitizeExportBaseName(fileName: string | null | undefined): string {
  const rawBase = (fileName ?? '').replace(/\.[^.]+$/, '');
  const sanitized = rawBase
    .replace(/[\x00-\x1f<>:"/\\|?*]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '');
  return sanitized || 'Worksheet';
}

export function buildExportDocumentTitle(
  fileName: string | null | undefined,
  aiAction?: AIFeatureAction | null
): string {
  const base = sanitizeExportBaseName(fileName);
  if (aiAction && AI_ACTION_EXPORT_PREFIX[aiAction]) {
    return `${AI_ACTION_EXPORT_PREFIX[aiAction]} - ${base} - Made with Sheetline`;
  }
  return `${base} - Made with Sheetline`;
}
