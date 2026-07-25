/**
 * §7 — The inspector.
 *
 * Reads the selected element's class string out of the current snapshot (which
 * is the file on disk), renders it as slots per variant layer, and writes every
 * change back through `applyClassString` — one token at a time.
 */
import * as React from 'react';
import { Plus, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import {
  addClass,
  buildInspectorModel,
  getSlotState,
  removeTokenByIndex,
  setSlotValue,
  setTokenAt,
  variantHasOverride,
} from '../../core/tw/model';
import { SIDE_LABELS, slotById, type Side, type SlotDef } from '../../core/tw/slots';
import { classStringOf, useActions, useApp, useSelectedElement } from '../store';
import { ColorSlotControl, ScaleSlotControl, SlotRow } from './inspector-controls';

const LAYOUT_SLOTS = ['display', 'flexDirection', 'justifyContent', 'alignItems', 'gap'];
const SIZING_SLOTS = ['width', 'height'];
const TYPOGRAPHY_SLOTS = ['fontSize', 'fontWeight', 'textAlign', 'textColor'];
const APPEARANCE_SLOTS = ['backgroundColor', 'borderRadius'];

const PADDING_SIDES: [Side, string][] = [
  ['all', 'paddingAll'],
  ['x', 'paddingX'],
  ['y', 'paddingY'],
  ['t', 'paddingTop'],
  ['r', 'paddingRight'],
  ['b', 'paddingBottom'],
  ['l', 'paddingLeft'],
];

const MARGIN_SIDES: [Side, string][] = [
  ['all', 'marginAll'],
  ['x', 'marginX'],
  ['y', 'marginY'],
  ['t', 'marginTop'],
  ['r', 'marginRight'],
  ['b', 'marginBottom'],
  ['l', 'marginLeft'],
];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="px-3 py-2">
      <h3 className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        {title}
      </h3>
      {children}
    </section>
  );
}

export function Inspector() {
  const { snapshot, scales, selection } = useApp();
  const actions = useActions();
  const element = useSelectedElement();
  const [variant, setVariant] = React.useState('');
  const [newClass, setNewClass] = React.useState('');

  const veId = element?.veId ?? null;
  const classString = veId === null ? '' : classStringOf(snapshot, veId);
  const model = React.useMemo(() => buildInspectorModel(classString, scales), [classString, scales]);

  // A slot change is one token swap on the class string, then one write.
  const write = React.useCallback(
    (next: string) => {
      if (veId === null || next === classString) return;
      void actions.applyClassString(veId, next);
    },
    [actions, veId, classString],
  );

  const setSlot = React.useCallback(
    (slotId: string, value: string | null) => {
      write(setSlotValue(classString, slotId, variant, value, scales));
    },
    [write, classString, variant, scales],
  );

  if (selection.length > 1) {
    return (
      <div className="p-3 text-xs text-muted-foreground">
        {selection.length} elements selected. The inspector edits one element at a time — the AI
        panel (M5) is where multi-select will earn its keep.
      </div>
    );
  }

  if (!element) {
    return (
      <div className="p-3 text-xs text-muted-foreground">
        Select an element in the preview or the layers tree.
      </div>
    );
  }

  const renderSlot = (slotId: string) => {
    const slot = slotById(slotId);
    if (!slot) return null;
    const state = getSlotState(model, variant, slotId);
    return (
      <SlotRow key={slotId} label={slot.label}>
        {slot.kind === 'color' ? (
          <ColorSlotControl
            slot={slot}
            state={state}
            scales={scales}
            onChange={(value) => setSlot(slotId, value)}
          />
        ) : (
          <ScaleSlotControl
            slot={slot}
            state={state}
            scales={scales}
            onChange={(value) => setSlot(slotId, value)}
          />
        )}
      </SlotRow>
    );
  };

  const renderSideCluster = (title: string, sides: [Side, string][]) => (
    <div className="mb-2">
      <p className="mb-1 text-[11px] font-medium text-muted-foreground">{title}</p>
      <div className="grid grid-cols-[2rem_1fr] gap-x-2 gap-y-1">
        {sides.map(([side, slotId]) => {
          const slot = slotById(slotId) as SlotDef;
          const state = getSlotState(model, variant, slotId);
          return (
            <React.Fragment key={slotId}>
              <span
                className={cn(
                  'flex h-7 items-center justify-center rounded border text-[10px] font-medium',
                  state.value !== null
                    ? 'border-transparent bg-secondary text-secondary-foreground'
                    : 'text-muted-foreground',
                )}
              >
                {SIDE_LABELS[side]}
              </span>
              <ScaleSlotControl
                slot={slot}
                state={state}
                scales={scales}
                onChange={(value) => setSlot(slotId, value)}
              />
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="flex h-full flex-col">
      <div className="border-b px-3 py-2">
        <p className="font-mono text-xs">
          {element.tagName}
          {element.attrs.id ? <span className="text-muted-foreground">#{element.attrs.id}</span> : null}
        </p>

        {/* Variant switcher: a dot marks a layer that carries an override. */}
        <Tabs value={variant} onValueChange={setVariant} className="mt-2">
          <TabsList className="flex w-full flex-wrap justify-start gap-0.5">
            {model.variantKeys.map((key) => (
              <TabsTrigger key={key || 'base'} value={key} className="font-mono">
                {key || 'base'}
                {variantHasOverride(model, key) && (
                  <span className="ml-0.5 size-1 rounded-full bg-current opacity-70" />
                )}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>

      <ScrollArea className="min-h-0 flex-1">
        <Section title="Layout">{LAYOUT_SLOTS.map(renderSlot)}</Section>
        <Separator />

        <Section title="Spacing">
          {renderSideCluster('Padding', PADDING_SIDES)}
          {renderSideCluster('Margin', MARGIN_SIDES)}
        </Section>
        <Separator />

        <Section title="Sizing">{SIZING_SLOTS.map(renderSlot)}</Section>
        <Separator />

        <Section title="Typography">{TYPOGRAPHY_SLOTS.map(renderSlot)}</Section>
        <Separator />

        <Section title="Appearance">{APPEARANCE_SLOTS.map(renderSlot)}</Section>
        <Separator />

        {/* The trust anchor: everything the slots didn't claim, shown as it is. */}
        <Section title={`Other classes (${model.unknown.length})`}>
          <div className="flex flex-wrap gap-1">
            {model.unknown.map((token) => (
              <UnknownChip
                key={`${token.index}-${token.raw}`}
                raw={token.raw}
                onRename={(next) => write(setTokenAt(classString, token.index, next))}
                onRemove={() => write(removeTokenByIndex(classString, token.index))}
              />
            ))}
            {model.unknown.length === 0 && (
              <p className="text-[11px] text-muted-foreground">Every class is mapped to a slot.</p>
            )}
          </div>

          <form
            className="mt-2 flex items-center gap-1"
            onSubmit={(event) => {
              event.preventDefault();
              if (!newClass.trim()) return;
              write(addClass(classString, newClass));
              setNewClass('');
            }}
          >
            <Input
              value={newClass}
              placeholder="+ add class"
              spellCheck={false}
              className="font-mono"
              onChange={(event) => setNewClass(event.target.value)}
            />
            <Button type="submit" variant="ghost" size="icon" className="size-7">
              <Plus className="size-3.5" />
            </Button>
          </form>
        </Section>

        <Separator />

        <Section title="class attribute">
          <ClassReadout classString={classString} unknown={model.unknown.map((u) => u.index)} />
        </Section>
      </ScrollArea>
    </div>
  );
}

function UnknownChip({
  raw,
  onRename,
  onRemove,
}: {
  raw: string;
  onRename(next: string): void;
  onRemove(): void;
}) {
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState(raw);

  if (editing) {
    return (
      <Input
        autoFocus
        value={draft}
        spellCheck={false}
        className="h-6 w-40 font-mono"
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => {
          setEditing(false);
          if (draft !== raw) onRename(draft);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            setEditing(false);
            if (draft !== raw) onRename(draft);
          }
          if (event.key === 'Escape') {
            setDraft(raw);
            setEditing(false);
          }
        }}
      />
    );
  }

  return (
    <Badge variant="outline" className="gap-0.5 pr-0.5">
      <button type="button" onClick={() => setEditing(true)} className="hover:underline">
        {raw}
      </button>
      <button type="button" onClick={onRemove} aria-label={`Remove ${raw}`} className="rounded p-0.5 hover:bg-accent">
        <X className="size-2.5" />
      </button>
    </Badge>
  );
}

/** The class string as written, with unclaimed tokens called out. */
function ClassReadout({ classString, unknown }: { classString: string; unknown: number[] }) {
  const unknownSet = new Set(unknown);

  // Walk once up front: each rendered part carries its own token index, so the
  // render itself stays a pure map over data.
  const parts: { text: string; tokenIndex: number | null }[] = [];
  let tokenIndex = -1;
  for (const text of classString.split(/(\s+)/)) {
    const isToken = text !== '' && !/^\s+$/.test(text);
    if (isToken) tokenIndex += 1;
    parts.push({ text, tokenIndex: isToken ? tokenIndex : null });
  }

  return (
    <code className="block whitespace-pre-wrap break-all rounded border bg-muted/40 p-2 font-mono text-[11px] leading-relaxed">
      {parts.map((part, i) => (
        <span
          key={i}
          className={cn(
            part.tokenIndex !== null &&
              unknownSet.has(part.tokenIndex) &&
              'rounded bg-amber-500/20 px-0.5 text-amber-700 dark:text-amber-300',
          )}
        >
          {part.text}
        </span>
      ))}
      {classString.trim() === '' && <span className="text-muted-foreground">(no classes)</span>}
    </code>
  );
}
