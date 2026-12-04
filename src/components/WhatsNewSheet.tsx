import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Sheet } from "@/components/ui/Sheet";
import { CHANGELOG, type ChangelogEntry } from "@/lib/changelog";
import { triggerHaptic } from "@/lib/haptics";
import type { AppLanguage } from "@/lib/i18n";

interface WhatsNewSheetProps {
  open: boolean;
  onDismiss: () => void;
  language?: AppLanguage;
}

function ReleaseSections({
  entry,
  isId,
}: {
  entry: ChangelogEntry;
  isId: boolean;
}) {
  const content = isId ? entry.id : entry.en;
  return (
    <div className="space-y-3">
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
    </div>
  );
}

export function WhatsNewSheet({
  open,
  onDismiss,
  language,
}: WhatsNewSheetProps) {
  const [expandedVersion, setExpandedVersion] = useState<string | null>(null);
  const latest = CHANGELOG[0];
  const previous = CHANGELOG.slice(1);
  const isId = language === "id";

  if (!open) return null;

  return (
    <Sheet
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onDismiss();
      }}
      title={
        isId
          ? `Yang Baru di Alokasi v${latest.version}`
          : `What's New in Alokasi v${latest.version}`
      }
      description={latest.date}
    >
      <div className="space-y-4">
        <ReleaseSections entry={latest} isId={isId} />

        {previous.length > 0 && (
          <div className="space-y-2 border-t border-border pt-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              {isId ? "Rilis Sebelumnya" : "Previous Releases"}
            </p>
            <div className="space-y-2">
              {previous.map((entry) => {
                const isExpanded = expandedVersion === entry.version;
                return (
                  <div
                    key={entry.version}
                    className="overflow-hidden rounded-2xl border border-border bg-surface"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        void triggerHaptic("light");
                        setExpandedVersion((cur) =>
                          cur === entry.version ? null : entry.version
                        );
                      }}
                      className="flex w-full items-center justify-between px-3.5 py-2.5 text-left transition-colors hover:bg-surface-high cursor-pointer"
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-foreground tabular-nums">
                          v{entry.version}
                        </span>
                        <span className="text-[11px] text-muted">{entry.date}</span>
                      </div>
                      <Icon
                        name={isExpanded ? "expand_less" : "expand_more"}
                        size={18}
                        className="text-muted"
                      />
                    </button>
                    {isExpanded && (
                      <div className="border-t border-border p-3">
                        <ReleaseSections entry={entry} isId={isId} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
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
