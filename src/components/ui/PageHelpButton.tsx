import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { Sheet } from "@/components/ui/Sheet";
import { triggerHaptic } from "@/lib/haptics";
import { PAGE_FAQ_CONTENT, type FaqPageId } from "@/lib/faqContent";

interface PageHelpButtonProps {
  page: FaqPageId;
}

export function PageHelpButton({ page }: PageHelpButtonProps) {
  const [open, setOpen] = useState(false);
  const content = PAGE_FAQ_CONTENT[page];

  return (
    <>
      <button
        type="button"
        aria-label={`${content.title} FAQ`}
        onClick={() => {
          void triggerHaptic("light");
          setOpen(true);
        }}
        className="inline-flex size-9 items-center justify-center rounded-full border border-foreground/10 bg-surface/75 backdrop-blur-xs text-muted transition-colors duration-150 hover:text-foreground cursor-pointer"
      >
        <Icon name="help" size={18} />
      </button>

      <Sheet
        open={open}
        onOpenChange={setOpen}
        title={content.title}
        description={content.subtitle}
      >
        <div className="space-y-2.5">
          {content.items.map((item) => (
            <div
              key={item.q}
              className="space-y-1 rounded-2xl border border-border bg-surface-high p-3.5"
            >
              <p className="text-xs font-semibold text-foreground">{item.q}</p>
              <p className="text-xs leading-relaxed text-muted">{item.a}</p>
            </div>
          ))}
        </div>
      </Sheet>
    </>
  );
}
