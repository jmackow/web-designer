/**
 * §7 — The inspector's controls.
 *
 * Every control is a pure function of the current class string and emits a new
 * one; nothing here writes to disk directly. Each change is a single token swap
 * (see core/tw/model.ts), which is what keeps the diff to one token.
 */
import * as React from 'react';
import { Check, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { arbitraryInner, isArbitrary, parseColorValue, type SlotDef } from '../../core/tw/slots';
import { SWATCHES, type Scales } from '../../core/tw/scales';
import type { SlotState } from '../../core/tw/model';

export const NONE = '__none__';
export const CUSTOM = '__custom__';

/** `15px` -> `[15px]`; an already-arbitrary value is left alone. */
export function toArbitrary(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  return isArbitrary(trimmed) ? trimmed : `[${trimmed}]`;
}

function CustomValueInput({
  value,
  placeholder,
  onCommit,
  onCancel,
}: {
  value: string;
  placeholder: string;
  onCommit(value: string): void;
  onCancel(): void;
}) {
  const [draft, setDraft] = React.useState(value);

  return (
    <div className="flex items-center gap-1">
      <Input
        autoFocus
        value={draft}
        placeholder={placeholder}
        spellCheck={false}
        className="font-mono"
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') onCommit(draft);
          if (event.key === 'Escape') onCancel();
        }}
      />
      <Button variant="ghost" size="icon" className="size-6" onClick={() => onCommit(draft)}>
        <Check className="size-3" />
      </Button>
      <Button variant="ghost" size="icon" className="size-6" onClick={onCancel}>
        <X className="size-3" />
      </Button>
    </div>
  );
}

interface SlotControlProps {
  slot: SlotDef;
  state: SlotState;
  scales: Scales;
  onChange(value: string | null): void;
}

/** A scale or enum slot: a Select over the Tailwind scale, plus "custom…". */
export function ScaleSlotControl({ slot, state, scales, onChange }: SlotControlProps) {
  const isCustom = state.value !== null && !state.isKnown;
  const [editing, setEditing] = React.useState(false);
  const options = React.useMemo(() => slot.options(scales), [slot, scales]);

  if (editing) {
    return (
      <CustomValueInput
        value={state.value ? arbitraryInner(state.value) : ''}
        placeholder="e.g. 15px"
        onCommit={(raw) => {
          const next = toArbitrary(raw);
          setEditing(false);
          onChange(next || null);
        }}
        onCancel={() => setEditing(false)}
      />
    );
  }

  const selectValue = state.value === null ? NONE : isCustom ? CUSTOM : state.value;

  return (
    <Select
      value={selectValue}
      onValueChange={(value) => {
        if (value === NONE) onChange(null);
        else if (value === CUSTOM) setEditing(true);
        else onChange(value);
      }}
    >
      <SelectTrigger className={cn(isCustom && 'font-mono')}>
        <SelectValue placeholder="unset">
          {state.value === null ? 'unset' : state.value}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NONE}>unset</SelectItem>
        <SelectSeparator />
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
        {slot.allowNegative && (
          <>
            <SelectSeparator />
            {/* Radix requires Label to live inside a Group. */}
            <SelectGroup>
              <SelectLabel>negative</SelectLabel>
              {options
                .filter((option) => /^[\d.]/.test(option.value))
                .map((option) => (
                  <SelectItem key={`-${option.value}`} value={`-${option.value}`}>
                    -{option.label}
                  </SelectItem>
                ))}
            </SelectGroup>
          </>
        )}
        <SelectSeparator />
        <SelectItem value={CUSTOM}>custom…</SelectItem>
      </SelectContent>
    </Select>
  );
}

/** A colour slot: family + shade, the specials, and an arbitrary escape hatch. */
export function ColorSlotControl({ slot, state, scales, onChange }: SlotControlProps) {
  const [editing, setEditing] = React.useState(false);
  const parsed = state.value ? parseColorValue(state.value, scales) : null;
  const isCustom = state.value !== null && isArbitrary(state.value);

  const families = Object.keys(scales.palette);
  const family = parsed?.special ? null : (parsed?.family ?? null);
  const shades = family ? (scales.palette[family] ?? []) : [];
  const opacity = parsed?.opacity ? `/${parsed.opacity}` : '';

  if (editing) {
    return (
      <CustomValueInput
        value={state.value ? arbitraryInner(state.value) : ''}
        placeholder="e.g. #0af"
        onCommit={(raw) => {
          const next = toArbitrary(raw);
          setEditing(false);
          onChange(next || null);
        }}
        onCancel={() => setEditing(false)}
      />
    );
  }

  const familyValue = state.value === null ? NONE : isCustom ? CUSTOM : (parsed?.family ?? CUSTOM);
  const preview = family && parsed?.shade ? SWATCHES[family]?.[parsed.shade] : undefined;

  return (
    <div className="flex items-center gap-1">
      <span
        aria-hidden
        className="size-4 shrink-0 rounded border"
        style={{
          background:
            preview ??
            (parsed?.special
              ? parsed.family === 'transparent'
                ? 'repeating-conic-gradient(#0002 0% 25%, transparent 0% 50%) 50% / 8px 8px'
                : parsed.family
              : isCustom
                ? arbitraryInner(state.value ?? '')
                : 'transparent'),
        }}
      />

      <Select
        value={familyValue}
        onValueChange={(value) => {
          if (value === NONE) onChange(null);
          else if (value === CUSTOM) setEditing(true);
          else if (scales.specialColors.includes(value)) onChange(`${value}${opacity}`);
          else {
            const shade = parsed?.shade && scales.palette[value]?.includes(parsed.shade)
              ? parsed.shade
              : (scales.palette[value]?.includes('500') ? '500' : (scales.palette[value]?.[0] ?? '500'));
            onChange(`${value}-${shade}${opacity}`);
          }
        }}
      >
        <SelectTrigger className="flex-1" aria-label={`${slot.label} colour`}>
          <SelectValue placeholder="unset">
            {state.value === null ? 'unset' : isCustom ? arbitraryInner(state.value) : (parsed?.family ?? state.value)}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>unset</SelectItem>
          <SelectSeparator />
          {/* Radix requires Label to live inside a Group. */}
          <SelectGroup>
            <SelectLabel>special</SelectLabel>
            {scales.specialColors.map((color) => (
              <SelectItem key={color} value={color}>
                {color}
              </SelectItem>
            ))}
          </SelectGroup>
          <SelectSeparator />
          <SelectGroup>
            <SelectLabel>palette</SelectLabel>
            {families.map((name) => (
              <SelectItem key={name} value={name}>
                {name}
              </SelectItem>
            ))}
          </SelectGroup>
          <SelectSeparator />
          <SelectItem value={CUSTOM}>custom…</SelectItem>
        </SelectContent>
      </Select>

      {family && shades.length > 0 && (
        <Select
          value={parsed?.shade ?? shades[0]}
          onValueChange={(shade) => onChange(`${family}-${shade}${opacity}`)}
        >
          <SelectTrigger className="w-20">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {shades.map((shade) => (
              <SelectItem key={shade} value={shade}>
                {shade}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </div>
  );
}

export function SlotRow({
  label,
  children,
  htmlFor,
}: {
  label: string;
  htmlFor?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-[5.5rem_1fr] items-center gap-2 py-0.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
