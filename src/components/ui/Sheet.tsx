import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { cn } from "@/lib/utils";
import { Icon } from "./Icon";

interface SheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  headerRight?: React.ReactNode;
  className?: string;
}

export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  headerRight,
  className,
}: SheetProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs animate-fade-in" />
        <Dialog.Content
          className={cn(
            "fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[92dvh] w-full max-w-md flex-col rounded-t-[28px] border-t border-x border-border bg-surface-low text-foreground shadow-2xl outline-none animate-sheet-up",
            className
          )}
        >
          <div className="flex justify-center pt-3 pb-1">
            <div className="h-1 w-9 rounded-full bg-surface-highest" />
          </div>

          <div className="flex items-center justify-between gap-3 border-b border-border px-5 pb-3 pt-1">
            <div className="min-w-0">
              <Dialog.Title className="truncate text-base font-semibold tracking-tight text-foreground">
                {title}
              </Dialog.Title>
              <Dialog.Description className={description ? "text-xs text-muted" : "sr-only"}>
                {description ?? `${title} sheet`}
              </Dialog.Description>
            </div>
            <div className="flex items-center gap-1.5">
              {headerRight}
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Close"
                  className="inline-flex size-9 items-center justify-center rounded-full text-muted transition-colors duration-150 hover:bg-surface-high hover:text-foreground cursor-pointer"
                >
                  <Icon name="close" size={20} />
                </button>
              </Dialog.Close>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4">
            {children}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
