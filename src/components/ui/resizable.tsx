/**
 * shadcn-style wrappers over react-resizable-panels v4.
 *
 * v4 renamed the primitives (Group / Panel / Separator) and interprets a plain
 * number as *pixels*, so sizes are passed through as percentage strings.
 */
import * as React from 'react';
import { GripVertical } from 'lucide-react';
import { Group, Panel, Separator } from 'react-resizable-panels';
import { cn } from '@/lib/utils';

export interface ResizablePanelGroupProps
  extends Omit<React.ComponentProps<typeof Group>, 'orientation'> {
  direction?: 'horizontal' | 'vertical';
}

export function ResizablePanelGroup({
  className,
  direction = 'horizontal',
  ...props
}: ResizablePanelGroupProps) {
  return (
    <Group
      orientation={direction}
      className={cn('h-full w-full', className)}
      {...props}
    />
  );
}

export interface ResizablePanelProps
  extends Omit<React.ComponentProps<typeof Panel>, 'defaultSize' | 'minSize' | 'maxSize'> {
  /** Percentage of the group, 0-100. */
  defaultSize?: number;
  minSize?: number;
  maxSize?: number;
}

export function ResizablePanel({
  defaultSize,
  minSize,
  maxSize,
  className,
  ...props
}: ResizablePanelProps) {
  return (
    <Panel
      defaultSize={defaultSize === undefined ? undefined : `${defaultSize}`}
      minSize={minSize === undefined ? undefined : `${minSize}`}
      maxSize={maxSize === undefined ? undefined : `${maxSize}`}
      className={cn('min-h-0 min-w-0 overflow-hidden', className)}
      {...props}
    />
  );
}

export function ResizableHandle({
  withHandle,
  className,
  children,
  ...props
}: React.ComponentProps<typeof Separator> & { withHandle?: boolean }) {
  return (
    <Separator
      className={cn(
        'relative flex items-center justify-center bg-border transition-colors hover:bg-[var(--ring)]',
        className,
      )}
      {...props}
    >
      {withHandle ? (
        <div className="z-10 flex size-4 items-center justify-center rounded-sm border bg-border">
          <GripVertical className="size-2.5" />
        </div>
      ) : (
        children
      )}
    </Separator>
  );
}
