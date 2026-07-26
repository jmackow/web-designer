/**
 * §5 — The preview. An iframe onto the local static server.
 *
 *   View mode  the raw file: links, hover and the page's own JS all work.
 *   Edit mode  the annotated copy with the overlay: hover, click-to-select,
 *              modifier-click to multi-select, and "+ AI" on the selection.
 */
import * as React from 'react';
import { Eye, MousePointerSquareDashed, RotateCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { previewUrl } from '../../core/preview-url';
import { useActions, useApp } from '../store';

interface OverlayMessage {
  source?: string;
  type?: string;
  veId?: number | null;
  additive?: boolean;
  selection?: number[];
  x?: number;
  y?: number;
}

export function Preview() {
  const { project, pagePath, mode, selection, reloadKey, scroll } = useApp();
  const actions = useActions();
  const frame = React.useRef<HTMLIFrameElement | null>(null);
  const [manualReloads, setManualReloads] = React.useState(0);

  // The nonce forces the iframe to re-fetch after a write, so the preview is
  // always showing the file that is now on disk.
  const src =
    project && pagePath
      ? `${previewUrl(project.origin, pagePath, mode)}?__ve=${reloadKey}.${manualReloads}`
      : null;

  const post = React.useCallback((message: Record<string, unknown>) => {
    frame.current?.contentWindow?.postMessage(message, '*');
  }, []);

  React.useEffect(() => {
    const onMessage = (event: MessageEvent<OverlayMessage>) => {
      const data = event.data;
      if (!data || data.source !== 've-overlay') return;

      switch (data.type) {
        case 've:ready':
          post({ type: 've:set-selection', veIds: selection });
          if (scroll.x || scroll.y) post({ type: 've:restore-scroll', x: scroll.x, y: scroll.y });
          break;
        case 've:select':
          if (typeof data.veId === 'number') {
            if (data.selection) actions.select(data.selection);
            else actions.toggleSelect(data.veId, Boolean(data.additive));
          }
          break;
        case 've:hover':
          actions.setHover(typeof data.veId === 'number' ? data.veId : null);
          break;
        case 've:add-context':
          if (typeof data.veId === 'number') actions.addToAiContext(data.veId);
          break;
        case 've:scroll':
          actions.setScroll(data.x ?? 0, data.y ?? 0);
          break;
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [actions, post, selection, scroll]);

  // Selection made in the layers tree is mirrored into the overlay.
  React.useEffect(() => {
    post({ type: 've:set-selection', veIds: selection });
    if (selection.length === 1) post({ type: 've:reveal', veId: selection[0] });
  }, [post, selection]);

  return (
    <div className="flex h-full flex-col bg-muted/30">
      <div className="flex items-center gap-2 border-b bg-background px-3 py-1.5">
        <Tabs value={mode} onValueChange={(value) => actions.setMode(value as 'edit' | 'view')}>
          <TabsList>
            <TabsTrigger value="edit">
              <MousePointerSquareDashed className="size-3" />
              Edit
            </TabsTrigger>
            <TabsTrigger value="view">
              <Eye className="size-3" />
              View
            </TabsTrigger>
          </TabsList>
        </Tabs>

        <span className="truncate font-mono text-[11px] text-muted-foreground">
          {pagePath ?? 'no page open'}
        </span>

        <div className="ml-auto flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            title="Reload preview"
            onClick={() => setManualReloads((n) => n + 1)}
          >
            <RotateCw className="size-3.5" />
          </Button>
        </div>
      </div>

      <div className="relative min-h-0 flex-1">
        {src ? (
          <iframe
            ref={frame}
            key={mode}
            src={src}
            title="preview"
            className="h-full w-full border-0 bg-white"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
            Open a project to see it here.
          </div>
        )}
      </div>
    </div>
  );
}
