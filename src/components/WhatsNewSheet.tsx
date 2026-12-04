import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Sheet } from "@/components/ui/Sheet";
import { getLatestChangelog } from "@/lib/changelog";
import { triggerHaptic } from "@/lib/haptics";
import type { AppLanguage } from "@/lib/i18n";

interface WhatsNewSheetProps {
  open: boolean;
  onDismiss: () => void;
  language?: AppLanguage;
}

export function WhatsNewSheet({
  open,
  onDismiss,
  language,
}: WhatsNewSheetProps) {
  const entry = getLatestChangelog();
  const isId = language === "id";
  const content = isId ? entry.id : entry.en;

  if (!open) return null;

  return (
    <Sheet
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onDismiss();
      }}
      title={
        isId
          ? `Yang Baru di Alokasi v${entry.version}`
          : `What's New in Alokasi v${entry.version}`
      }
      description={entry.date}
    >
      <div className="space-y-4">
        {/* Features Section */}
        {content.features.length > 0 && (
          <div className="space-y-2 rounded-2xl border border-primary/25 bg-primary/8 p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-primary">
              <Icon name="auto_awesome" size={15} filled />
              <span>{isId ? "Fitur Baru" : "Features"}</span>
            </div>
            <ul className="space-y-1.5 text-xs leading-relaxed text-foreground">
              {content.features.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2 text-pretty">
                  <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Bug Fixes Section */}
        {content.fixes.length > 0 && (
          <div className="space-y-2 rounded-2xl border border-border bg-surface-high p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-info">
              <Icon name="build_circle" size={15} />
              <span>{isId ? "Perbaikan & Poles UI" : "Bug Fixes"}</span>
            </div>
            <ul className="space-y-1.5 text-xs leading-relaxed text-foreground">
              {content.fixes.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2 text-pretty">
                  <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-info" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <Button
          variant="primary"
          className="w-full"
          onClick={() => {
            void triggerHaptic("light");
            onDismiss();
          }}
        >
          <span>{isId ? "Sip, Lanjut" : "Got it"}</span>
        </Button>
      </div>
    </Sheet>
  );
}
