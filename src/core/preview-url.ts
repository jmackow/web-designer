/**
 * The preview URL scheme, shared by the main process (which serves it) and the
 * renderer (which points the iframe at it).
 *
 *   view mode -> /<page>            the raw file
 *   edit mode -> /__ve/edit/<page>  the annotated + instrumented copy
 */
export const EDIT_PREFIX = '/__ve/edit/';

export function previewUrl(origin: string, page: string, mode: 'view' | 'edit'): string {
  const encoded = page.split('/').map(encodeURIComponent).join('/');
  return mode === 'edit' ? `${origin}${EDIT_PREFIX}${encoded}` : `${origin}/${encoded}`;
}
