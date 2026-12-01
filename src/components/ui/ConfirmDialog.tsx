import { useEffect } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { triggerHaptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";

interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "danger" | "primary";
  onConfirm: () => void | Promise<void>;
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "danger",
  onConfirm,
}: ConfirmDialogProps) {
  useEffect(() => {
    if (open) {
      void triggerHaptic("warning");
    }
  }, [open]);

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="sheet-overlay fixed inset-0 z-[60] bg-black/75 backdrop-blur-xs" />
        <Dialog.Content className="glass-sheet fixed left-1/2 top-1/2 z-[60] w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-3xl border border-border p-5 text-foreground shadow-2xl outline-none">
          <div className="flex items-start gap-3">
            <div
              className={cn(
                "flex size-10 shrink-0 items-center justify-center rounded-2xl border",
                tone === "danger"
                  ? "border-danger/30 bg-danger/15 text-danger"
                  : "border-primary/30 bg-primary/15 text-primary"
              )}
            >
              <Icon
                name={tone === "danger" ? "warning" : "help"}
                size={20}
              />
            </div>
            <div className="min-w-0">
              <Dialog.Title className="text-base font-bold text-foreground">
                {title}
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-xs leading-relaxed text-muted">
                {description}
              </Dialog.Description>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-2.5">
            <Button
              variant="tonal"
              size="sm"
              onClick={() => onOpenChange(false)}
            >
              <span>{cancelLabel}</span>
            </Button>
            <Button
              variant={tone === "danger" ? "danger" : "primary"}
              size="sm"
              onClick={async () => {
                await onConfirm();
                void triggerHaptic(tone === "danger" ? "medium" : "success");
                onOpenChange(false);
              }}
            >
              <span>{confirmLabel}</span>
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
