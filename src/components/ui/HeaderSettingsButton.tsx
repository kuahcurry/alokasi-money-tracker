import { Icon } from "@/components/ui/Icon";
import { triggerHaptic } from "@/lib/haptics";
import { t, type AppLanguage } from "@/lib/i18n";

interface HeaderSettingsButtonProps {
  onClick?: () => void;
  language?: AppLanguage;
}

export function HeaderSettingsButton({
  onClick,
  language,
}: HeaderSettingsButtonProps) {
  if (!onClick) return null;

  return (
    <button
      type="button"
      onClick={() => {
        void triggerHaptic("light");
        onClick();
      }}
      aria-label={t(language, "nav.settings")}
      className="inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-foreground/10 bg-surface text-muted transition-[color,transform] duration-150 hover:text-foreground active:scale-95 cursor-pointer"
    >
      <Icon name="settings" size={19} />
    </button>
  );
}
