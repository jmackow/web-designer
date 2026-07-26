/**
 * §8 — The AI panel. Deliberately inert in this build.
 *
 * M5 wires the providers up; the UI here is the seam:
 *  - the context chips below are already fed by the preview's "+ AI" affordance
 *    and by the current selection, and they carry the `{ veId, selector }` the
 *    tools will need;
 *  - the tools themselves (`editClass`, `editSource`) call the same
 *    `ProjectSession` methods the inspector calls today, so there will be one
 *    write path, not two.
 */
import * as React from 'react';
import { CornerDownLeft, Sparkles, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { elementOf, useActions, useApp } from '../store';

/** TODO(M6): populate from the provider registry (Claude Code / API / Ollama). */
const MODELS = [
  { value: 'claude-code', label: 'Claude Code (CLI)' },
  { value: 'api', label: 'Anthropic API' },
  { value: 'ollama', label: 'Ollama (local)' },
];

export function AiPanel() {
  const { snapshot, aiContext, selection } = useApp();
  const actions = useActions();
  const [model, setModel] = React.useState(MODELS[0].value);
  const [prompt, setPrompt] = React.useState('');

  const chips = [...new Set([...aiContext, ...selection])];

  const describe = (veId: number) => {
    const element = elementOf(snapshot, veId);
    if (!element) return `#${veId}`;
    const first = (element.classAttr?.raw ?? '').trim().split(/\s+/)[0];
    return `${element.tagName}${element.attrs.id ? `#${element.attrs.id}` : first ? `.${first}` : ''}`;
  };

  return (
    <div className="flex h-full flex-col gap-2 border-t bg-background px-3 py-2">
      <div className="flex items-center gap-2">
        <Sparkles className="size-3.5 text-muted-foreground" />
        <span className="text-xs font-medium">AI</span>

        <div className="w-48">
          <Select value={model} onValueChange={setModel}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {MODELS.map((entry) => (
                <SelectItem key={entry.value} value={entry.value}>
                  {entry.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <span className="ml-auto text-[11px] text-muted-foreground">
          Providers land in M5 — this panel does not send anything yet.
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1">
        {chips.length === 0 ? (
          <span className="text-[11px] text-muted-foreground">
            Select elements in the preview, or use “+ AI” on a selection, to reference them here.
          </span>
        ) : (
          chips.map((veId) => (
            <Badge key={veId} variant="muted" className="gap-0.5 pr-0.5">
              {describe(veId)}
              <button
                type="button"
                aria-label={`Remove ${describe(veId)} from context`}
                className="rounded p-0.5 hover:bg-accent"
                onClick={() => actions.removeFromAiContext(veId)}
              >
                <X className="size-2.5" />
              </button>
            </Badge>
          ))
        )}
      </div>

      <form
        className="flex items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          // TODO(M5): send { prompt, model, context: chips } to the provider.
        }}
      >
        <Input
          value={prompt}
          disabled
          placeholder="Ask for a change… (M5)"
          onChange={(event) => setPrompt(event.target.value)}
        />
        <Button type="submit" size="sm" disabled>
          <CornerDownLeft className="size-3.5" />
          Send
        </Button>
      </form>
    </div>
  );
}
