/** §6 — Left panel: Pages and Layers. */
import * as React from 'react';
import { ChevronRight, FileCode2, Hash, Type } from 'lucide-react';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import { ancestorPath } from '../../core/layers';
import type { LayerNode, PageModel } from '../../core/types';
import { useActions, useApp } from '../store';

function PagesTab() {
  const { project, pagePath } = useApp();
  const actions = useActions();

  if (!project) {
    return <p className="p-3 text-xs text-muted-foreground">No project open.</p>;
  }

  return (
    <ul className="p-1">
      {project.info.pages.map((page) => (
        <li key={page.path}>
          <button
            type="button"
            onClick={() => void actions.openPage(page.path)}
            className={cn(
              'flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs transition-colors',
              page.path === pagePath ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/50',
            )}
          >
            <FileCode2 className="size-3.5 shrink-0 opacity-60" />
            <span className="truncate font-mono">{page.path}</span>
          </button>
        </li>
      ))}
      {project.info.pages.length === 0 && (
        <li className="p-2 text-xs text-muted-foreground">No .html files in this folder.</li>
      )}
      {/* TODO(later): new / rename / delete page. */}
    </ul>
  );
}

interface LayerRowProps {
  node: LayerNode;
  depth: number;
  isOpen(node: LayerNode, depth: number): boolean;
  toggle(veId: number, open: boolean): void;
}

function LayerRow({ node, depth, isOpen: isOpenFor, toggle }: LayerRowProps) {
  const { selection, hover } = useApp();
  const actions = useActions();
  const isOpen = isOpenFor(node, depth);
  const isSelected = selection.includes(node.veId);
  const hasChildren = node.children.length > 0;

  return (
    <li>
      <div
        className={cn(
          'group flex items-center gap-1 rounded px-1 py-1 text-xs transition-colors',
          isSelected && 'bg-accent text-accent-foreground',
          !isSelected && hover === node.veId && 'bg-accent/40',
          !isSelected && 'hover:bg-accent/40',
        )}
        style={{ paddingLeft: depth * 12 + 4 }}
        onMouseEnter={() => actions.setHover(node.veId)}
        onMouseLeave={() => actions.setHover(null)}
      >
        <button
          type="button"
          className={cn('shrink-0 rounded p-0.5', !hasChildren && 'invisible')}
          onClick={() => toggle(node.veId, !isOpen)}
          aria-label={isOpen ? 'Collapse' : 'Expand'}
        >
          <ChevronRight className={cn('size-3 transition-transform', isOpen && 'rotate-90')} />
        </button>

        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
          onClick={(event) => actions.toggleSelect(node.veId, event.metaKey || event.ctrlKey || event.shiftKey)}
        >
          <span className="font-mono text-[11px] text-foreground">{node.tagName}</span>
          {node.hint && (
            <span
              className={cn(
                'flex min-w-0 items-center gap-1 truncate text-[11px]',
                node.hintKind === 'text' ? 'text-muted-foreground italic' : 'text-muted-foreground font-mono',
              )}
            >
              {node.hintKind === 'id' && <Hash className="size-2.5 shrink-0" />}
              {node.hintKind === 'text' && <Type className="size-2.5 shrink-0" />}
              <span className="truncate">{node.hintKind === 'id' ? node.hint.slice(1) : node.hint}</span>
            </span>
          )}
        </button>
      </div>

      {hasChildren && isOpen && (
        <ul>
          {node.children.map((child) => (
            <LayerRow
              key={child.veId}
              node={child}
              depth={depth + 1}
              isOpen={isOpenFor}
              toggle={toggle}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

function LayersTab() {
  const { snapshot, selection } = useApp();
  /** What the user has explicitly opened or closed; everything else is derived. */
  const [overrides, setOverrides] = React.useState<Map<number, boolean>>(new Map());

  // Nodes on the path to the selection are open unless the user closed them,
  // so selecting in the preview reveals the node in the tree without an effect
  // having to push state around.
  const onPath = React.useMemo(() => {
    const ids = new Set<number>();
    if (!snapshot) return ids;
    const page = { byId: new Map(snapshot.elements.map((el) => [el.veId, el])) } as PageModel;
    for (const veId of selection) for (const id of ancestorPath(page, veId)) ids.add(id);
    return ids;
  }, [snapshot, selection]);

  const isOpen = React.useCallback(
    (node: LayerNode, depth: number) => {
      const override = overrides.get(node.veId);
      if (override !== undefined) return override;
      return depth === 0 || onPath.has(node.veId);
    },
    [overrides, onPath],
  );

  const toggle = React.useCallback((veId: number, open: boolean) => {
    setOverrides((previous) => new Map(previous).set(veId, open));
  }, []);

  if (!snapshot) return <p className="p-3 text-xs text-muted-foreground">No page open.</p>;

  return (
    <ul className="p-1">
      {snapshot.layers.map((node) => (
        <LayerRow key={node.veId} node={node} depth={0} isOpen={isOpen} toggle={toggle} />
      ))}
    </ul>
  );
}

export function LeftPanel() {
  return (
    <Tabs defaultValue="pages" className="flex h-full flex-col">
      <div className="border-b px-2 py-1.5">
        <TabsList className="w-full">
          <TabsTrigger value="pages" className="flex-1">
            Pages
          </TabsTrigger>
          <TabsTrigger value="layers" className="flex-1">
            Layers
          </TabsTrigger>
        </TabsList>
      </div>

      <TabsContent value="pages" className="min-h-0 flex-1">
        <ScrollArea className="h-full">
          <PagesTab />
        </ScrollArea>
      </TabsContent>

      <TabsContent value="layers" className="min-h-0 flex-1">
        <ScrollArea className="h-full">
          <LayersTab />
        </ScrollArea>
      </TabsContent>
    </Tabs>
  );
}
