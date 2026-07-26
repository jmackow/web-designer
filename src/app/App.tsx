/** §4 — The layout: left panel, preview, inspector, AI panel across the bottom. */
import { AlertTriangle, FolderOpen, Sparkles, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from '@/components/ui/resizable';
import { AiPanel } from './components/AiPanel';
import { Inspector } from './components/Inspector';
import { LeftPanel } from './components/LeftPanel';
import { Preview } from './components/Preview';
import { AppProvider, useActions, useApp } from './store';

function TitleBar() {
  const { project, busy } = useApp();
  const actions = useActions();

  return (
    <header className="flex items-center gap-2 border-b px-3 py-1.5">
      <span className="text-xs font-semibold">Visual HTML Editor</span>
      <span className="truncate font-mono text-[11px] text-muted-foreground">
        {project ? project.info.dir : 'no project open'}
      </span>
      <div className="ml-auto flex items-center gap-1">
        <Button variant="ghost" size="sm" disabled={busy} onClick={() => void actions.openSample()}>
          <Sparkles className="size-3.5" />
          Sample
        </Button>
        <Button variant="outline" size="sm" disabled={busy} onClick={() => void actions.pickProject()}>
          <FolderOpen className="size-3.5" />
          Open folder
        </Button>
      </div>
    </header>
  );
}

function ErrorBar() {
  const { error } = useApp();
  const actions = useActions();
  if (!error) return null;

  return (
    <div className="flex items-start gap-2 border-b bg-destructive/10 px-3 py-1.5 text-[11px] text-destructive">
      <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
      <span className="flex-1 font-mono">{error}</span>
      <button type="button" onClick={actions.dismissError} aria-label="Dismiss">
        <X className="size-3.5" />
      </button>
    </div>
  );
}

function Empty() {
  const actions = useActions();
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
      <p className="max-w-md text-sm text-muted-foreground">
        Open a folder of hand-written HTML. The files stay the source of truth — every edit here is
        a minimal, surgical change to them.
      </p>
      <div className="flex gap-2">
        <Button onClick={() => void actions.openSample()}>Open the sample project</Button>
        <Button variant="outline" onClick={() => void actions.pickProject()}>
          Open a folder…
        </Button>
      </div>
    </div>
  );
}

function Workspace() {
  const { project } = useApp();

  return (
    <div className="flex h-full flex-col">
      <TitleBar />
      <ErrorBar />

      <div className="min-h-0 flex-1">
        {project ? (
          <ResizablePanelGroup direction="vertical">
            <ResizablePanel defaultSize={78} minSize={40}>
              <ResizablePanelGroup direction="horizontal">
                <ResizablePanel defaultSize={18} minSize={12} maxSize={32}>
                  <LeftPanel />
                </ResizablePanel>
                <ResizableHandle withHandle />

                <ResizablePanel defaultSize={57} minSize={30}>
                  <Preview />
                </ResizablePanel>
                <ResizableHandle withHandle />

                <ResizablePanel defaultSize={25} minSize={18} maxSize={40}>
                  <Inspector />
                </ResizablePanel>
              </ResizablePanelGroup>
            </ResizablePanel>

            <ResizableHandle withHandle />
            <ResizablePanel defaultSize={22} minSize={10} maxSize={45}>
              <AiPanel />
            </ResizablePanel>
          </ResizablePanelGroup>
        ) : (
          <Empty />
        )}
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <Workspace />
    </AppProvider>
  );
}
