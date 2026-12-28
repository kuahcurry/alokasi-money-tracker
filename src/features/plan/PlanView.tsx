import { useEffect, useMemo, useState } from "react";
import * as Tabs from "@radix-ui/react-tabs";
import {
  formatStoreLinkLabel,
  searchOnlineBrandLogos,
  type BrandLogoSuggestion,
} from "@/lib/brandLogo";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { HeaderSettingsButton } from "@/components/ui/HeaderSettingsButton";
import { Icon } from "@/components/ui/Icon";
import { NumericInput } from "@/components/ui/NumericInput";
import { PageHelpButton } from "@/components/ui/PageHelpButton";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { Sheet } from "@/components/ui/Sheet";
import { SlidingSegmentedControl } from "@/components/ui/SlidingSegmentedControl";
import {
  addWishlistItem,
  contributeToGoal,
  deleteIOU,
  deleteRecurringRule,
  deleteSavingsGoal,
  deleteWishlistItem,
  logRecurringRuleNow,
  resolveWishlistItem,
  toggleNoSpendDay,
  toggleRecurringRule,
  toggleSettleIOU,
  upsertIOU,
  upsertRecurringRule,
  upsertSavingsGoal,
} from "@/db/actions";
import type {
  AppSettings,
  Bucket,
  IOURecord,
  NoSpendDay,
  RecurringRule,
  SavingsGoal,
  Transaction,
  Wallet,
  WishlistItem,
} from "@/db/types";
import type { CycleSummary } from "@/lib/allocator";
import {
  computeDisciplineStreaks,
  computeGoalProjection,
} from "@/lib/analytics";
import { formatIDR, parseIDRInput } from "@/lib/currency";
import { triggerHaptic } from "@/lib/haptics";
import { t } from "@/lib/i18n";
import { BUCKET_COLOR_LIST, BUCKET_COLOR_TOKENS, type BucketColorKey } from "@/lib/tokens";
import { cn, formatShortDate, getTodayISO } from "@/lib/utils";

interface PlanViewProps {
  settings: AppSettings;
  summary: CycleSummary;
  activeBuckets: Bucket[];
  wallets: Wallet[];
  allTransactions: Transaction[];
  recurringRules: RecurringRule[];
  dueRecurringRules: RecurringRule[];
  savingsGoals: SavingsGoal[];
  wishlistItems: WishlistItem[];
  ious: IOURecord[];
  noSpendDays: NoSpendDay[];
  initialSubTab?: "goals" | "cooldown" | "ious" | "recurring";
  onOpenAffordability?: () => void;
  onOpenSettings?: () => void;
  onNotify: (msg: string) => void;
}

const COOLDOWN_CHOICES = [
  { hours: 24, label: "24h" },
  { hours: 48, label: "48h" },
  { hours: 72, label: "3 days" },
  { hours: 168, label: "7 days" },
];

export function PlanView({
  settings,
  summary,
  activeBuckets,
  wallets,
  allTransactions,
  recurringRules,
  dueRecurringRules,
  savingsGoals,
  wishlistItems,
  ious,
  noSpendDays,
  initialSubTab = "goals",
  onOpenAffordability,
  onOpenSettings,
  onNotify,
}: PlanViewProps) {
  const masked = settings.privacyBlur;
  const lang = settings.language;
  const [subTab, setSubTab] = useState<"goals" | "cooldown" | "ious" | "recurring">(
    initialSubTab
  );

  // Goal sheets
  const [goalSheetOpen, setGoalSheetOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<SavingsGoal | null>(null);
  const [goalName, setGoalName] = useState("");
  const [goalTargetRaw, setGoalTargetRaw] = useState("");
  const [goalCurrentRaw, setGoalCurrentRaw] = useState("0");
  const [goalDate, setGoalDate] = useState("2027-06-01");
  const [goalColor, setGoalColor] = useState<BucketColorKey>("emerald");

  const [fundGoal, setFundGoal] = useState<SavingsGoal | null>(null);
  const [fundAmountRaw, setFundAmountRaw] = useState("");

  // Wishlist sheet
  const [wishSheetOpen, setWishSheetOpen] = useState(false);
  const [wishName, setWishName] = useState("");
  const [wishAmountRaw, setWishAmountRaw] = useState("");
  const [wishBucketId, setWishBucketId] = useState(
    activeBuckets.find((b) => !b.isSavingsBucket)?.id ?? activeBuckets[0]?.id ?? ""
  );
  const [wishHours, setWishHours] = useState(48);
  const [wishNote, setWishNote] = useState("");
  const [wishLinks, setWishLinks] = useState<string[]>([""]);

  // IOU sheet
  const [iouSheetOpen, setIouSheetOpen] = useState(false);
  const [iouPerson, setIouPerson] = useState("");
  const [iouAmountRaw, setIouAmountRaw] = useState("");
  const [iouDirection, setIouDirection] = useState<"owed_to_me" | "i_owe">(
    "owed_to_me"
  );
  const [iouNote, setIouNote] = useState("");

  // Recurring sheet
  const [recSheetOpen, setRecSheetOpen] = useState(false);
  const [editingRec, setEditingRec] = useState<RecurringRule | null>(null);
  const [recName, setRecName] = useState("");
  const [recAmountRaw, setRecAmountRaw] = useState("");
  const [recFreq, setRecFreq] = useState<"monthly" | "weekly">("monthly");
  const [recDueDay, setRecDueDay] = useState(1);
  const [recBucketId, setRecBucketId] = useState(activeBuckets[0]?.id ?? "");
  const [recWalletId, setRecWalletId] = useState(wallets[0]?.id ?? "");
  const [recLogoUrl, setRecLogoUrl] = useState<string>("");
  const [brandSuggestions, setBrandSuggestions] = useState<BrandLogoSuggestion[]>([]);
  const [brandSearching, setBrandSearching] = useState(false);

  useEffect(() => {
    if (!recSheetOpen) return;
    const q = recName.trim();
    if (q.length < 2) {
      setBrandSuggestions([]);
      setBrandSearching(false);
      return;
    }
    let cancelled = false;
    setBrandSearching(true);
    const timer = window.setTimeout(() => {
      searchOnlineBrandLogos(q)
        .then((list) => {
          if (cancelled) return;
          setBrandSuggestions(list);
          if (!recLogoUrl && !editingRec?.logoUrl && list.length > 0) {
            setRecLogoUrl(list[0].logoUrl);
          }
        })
        .catch(() => {
          if (!cancelled) setBrandSuggestions([]);
        })
        .finally(() => {
          if (!cancelled) setBrandSearching(false);
        });
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recSheetOpen, recName]);

  const streaks = useMemo(
    () => computeDisciplineStreaks(allTransactions, summary, noSpendDays, new Date()),
    [allTransactions, summary, noSpendDays]
  );

  const dueIds = useMemo(
    () => new Set(dueRecurringRules.map((r) => r.id)),
    [dueRecurringRules]
  );

  const bucketMap = useMemo(
    () => new Map(activeBuckets.map((b) => [b.id, b])),
    [activeBuckets]
  );

  const skippedTotal = useMemo(
    () =>
      wishlistItems
        .filter((w) => w.status === "skipped")
        .reduce((sum, w) => sum + w.amount, 0),
    [wishlistItems]
  );

  const iouTotals = useMemo(() => {
    let owedToMe = 0;
    let iOwe = 0;
    for (const item of ious) {
      if (item.status !== "open") continue;
      if (item.direction === "owed_to_me") owedToMe += item.amount;
      else iOwe += item.amount;
    }
    return { owedToMe, iOwe };
  }, [ious]);

  const handleToggleNoSpend = async () => {
    const marked = await toggleNoSpendDay(getTodayISO());
    void triggerHaptic("success");
    onNotify(marked ? "Today marked as No-Spend day" : "Removed today's No-Spend mark");
  };

  const openGoalEditor = (goal?: SavingsGoal) => {
    if (goal) {
      setEditingGoal(goal);
      setGoalName(goal.name);
      setGoalTargetRaw(String(goal.targetAmount));
      setGoalCurrentRaw(String(goal.currentAmount));
      setGoalDate(goal.targetDate);
      setGoalColor(goal.color);
    } else {
      setEditingGoal(null);
      setGoalName("");
      setGoalTargetRaw("");
      setGoalCurrentRaw("0");
      setGoalDate("2027-06-01");
      setGoalColor("emerald");
    }
    setGoalSheetOpen(true);
  };

  const handleSaveGoal = async () => {
    const target = parseIDRInput(goalTargetRaw);
    if (!goalName.trim() || target <= 0) return;
    await upsertSavingsGoal({
      id: editingGoal?.id,
      createdAt: editingGoal?.createdAt,
      name: goalName.trim(),
      icon: "flag",
      color: goalColor,
      targetAmount: target,
      currentAmount: parseIDRInput(goalCurrentRaw),
      targetDate: goalDate,
      sortOrder: editingGoal?.sortOrder ?? savingsGoals.length,
    });
    setGoalSheetOpen(false);
    onNotify(editingGoal ? "Goal updated" : "Savings goal created");
  };

  const handleContributeGoal = async () => {
    if (!fundGoal) return;
    const amt = parseIDRInput(fundAmountRaw);
    if (amt <= 0) return;
    await contributeToGoal(fundGoal.id, amt);
    setFundGoal(null);
    setFundAmountRaw("");
    onNotify(`Added ${formatIDR(amt, { compact: true })} to ${fundGoal.name}`);
  };

  const handleAddWishlist = async () => {
    const amt = parseIDRInput(wishAmountRaw);
    if (!wishName.trim() || amt <= 0 || !wishBucketId) return;
    await addWishlistItem({
      name: wishName.trim(),
      amount: amt,
      bucketId: wishBucketId,
      cooldownHours: wishHours,
      note: wishNote,
      links: wishLinks,
    });
    setWishName("");
    setWishAmountRaw("");
    setWishNote("");
    setWishLinks([""]);
    setWishSheetOpen(false);
    onNotify("Added to cooldown wishlist");
  };

  const handleSaveIOU = async () => {
    const amt = parseIDRInput(iouAmountRaw);
    if (!iouPerson.trim() || amt <= 0) return;
    await upsertIOU({
      person: iouPerson.trim(),
      amount: amt,
      direction: iouDirection,
      note: iouNote,
      date: getTodayISO(),
      status: "open",
    });
    setIouPerson("");
    setIouAmountRaw("");
    setIouNote("");
    setIouSheetOpen(false);
    onNotify("IOU recorded");
  };

  const openRecEditor = (rule?: RecurringRule) => {
    if (rule) {
      setEditingRec(rule);
      setRecName(rule.name);
      setRecAmountRaw(String(rule.amount));
      setRecFreq(rule.frequency);
      setRecDueDay(rule.dueDay);
      setRecBucketId(rule.bucketId);
      setRecWalletId(rule.walletId);
      setRecLogoUrl(rule.logoUrl ?? "");
    } else {
      setEditingRec(null);
      setRecName("");
      setRecAmountRaw("");
      setRecFreq("monthly");
      setRecDueDay(1);
      setRecBucketId(activeBuckets[0]?.id ?? "");
      setRecWalletId(wallets[0]?.id ?? "");
      setRecLogoUrl("");
    }
    setBrandSuggestions([]);
    setRecSheetOpen(true);
  };

  const handleSaveRec = async () => {
    const amt = parseIDRInput(recAmountRaw);
    if (!recName.trim() || amt <= 0 || !recBucketId || !recWalletId) return;
    await upsertRecurringRule({
      id: editingRec?.id,
      name: recName.trim(),
      amount: amt,
      frequency: recFreq,
      dueDay: recDueDay,
      bucketId: recBucketId,
      walletId: recWalletId,
      icon: "event_repeat",
      logoUrl: recLogoUrl.trim() || undefined,
      active: editingRec?.active ?? true,
      lastLoggedCycleKey: editingRec?.lastLoggedCycleKey,
      lastLoggedDate: editingRec?.lastLoggedDate,
    });
    setRecSheetOpen(false);
    onNotify("Recurring rule saved");
  };

  const nowMs = Date.now();
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    run: () => void | Promise<void>;
  } | null>(null);

  return (
    <div className="space-y-5 pb-4">
      <header className="flex items-center justify-between gap-2 pt-1 lg:border-b lg:border-border/60 lg:pb-4 lg:pt-0">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground lg:text-2xl">
            {t(lang, "plan.title")}
          </h1>
          <p className="text-xs text-muted">
            {t(lang, "plan.subtitle")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <PageHelpButton page="plan" />
          <div className="lg:hidden">
            <HeaderSettingsButton onClick={onOpenSettings} language={lang} />
          </div>
        </div>
      </header>

      {/* D3: Streaks & No-Spend Scorecard */}
      <Card className="flex items-center justify-between gap-3 p-4">
        <div className="flex items-center gap-4">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
              {t(lang, "plan.paceStreak")}
            </p>
            <p className="mt-0.5 text-lg font-bold text-primary tabular-nums">
              {streaks.underBudgetStreak}d
            </p>
          </div>
          <div className="h-8 w-px bg-border" />
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
              {t(lang, "plan.noSpend")}
            </p>
            <p className="mt-0.5 text-lg font-bold text-foreground tabular-nums">
              {streaks.noSpendCountThisCycle}d
            </p>
          </div>
        </div>

        <Button
          variant={streaks.isTodayNoSpend ? "primary" : "tonal"}
          size="sm"
          onClick={handleToggleNoSpend}
        >
          <Icon
            name={streaks.isTodayNoSpend ? "check_circle" : "do_not_disturb_on"}
            size={16}
            filled={streaks.isTodayNoSpend}
          />
          <span>
            {streaks.isTodayNoSpend
              ? t(lang, "plan.noSpendToday")
              : t(lang, "plan.markNoSpend")}
          </span>
        </Button>
      </Card>

      <Tabs.Root
        value={subTab}
        onValueChange={(v) =>
          setSubTab(v as "goals" | "cooldown" | "ious" | "recurring")
        }
        className="space-y-4"
      >
        <SlidingSegmentedControl
          value={subTab}
          onChange={setSubTab}
          className="bg-surface lg:max-w-md"
          options={[
            { id: "goals", label: t(lang, "plan.tabGoals") },
            { id: "cooldown", label: t(lang, "plan.tabWishlist") },
            { id: "ious", label: t(lang, "plan.tabIous") },
            {
              id: "recurring",
              label:
                dueRecurringRules.length > 0
                  ? `${t(lang, "plan.tabBills")} (${dueRecurringRules.length})`
                  : t(lang, "plan.tabBills"),
            },
          ]}
        />

        {/* D2: Savings Goals */}
        <Tabs.Content value="goals" className="space-y-3 outline-none">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted">
              {t(lang, "plan.goalsHeader")}
            </span>
            <Button variant="tonal" size="sm" onClick={() => openGoalEditor()}>
              <Icon name="add" size={16} />
              <span>{t(lang, "plan.newGoal")}</span>
            </Button>
          </div>

          {savingsGoals.length === 0 ? (
            <Card className="px-6 py-10 text-center text-xs leading-relaxed text-muted">
              {t(lang, "plan.goalsEmpty")}
            </Card>
          ) : (
            <div className="space-y-2.5 lg:grid lg:grid-cols-2 lg:gap-3 lg:space-y-0">
              {savingsGoals.map((goal) => {
                const proj = computeGoalProjection(goal);
                const token = BUCKET_COLOR_TOKENS[goal.color];
                return (
                  <Card key={goal.id} className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => openGoalEditor(goal)}
                        className="text-left cursor-pointer"
                      >
                        <p className="text-sm font-semibold text-foreground">
                          {goal.name}
                        </p>
                        <p className="text-xs text-muted tabular-nums">
                          Target {formatIDR(goal.targetAmount, { compact: true, masked })} ·{" "}
                          {proj.monthsLeft}mo left
                        </p>
                      </button>
                      <Button
                        variant="tonal"
                        size="sm"
                        onClick={() => {
                          setFundGoal(goal);
                          setFundAmountRaw("");
                        }}
                      >
                        <Icon name="add" size={15} />
                        <span>{t(lang, "plan.fund")}</span>
                      </Button>
                    </div>

                    <ProgressBar
                      valuePct={proj.progressPct}
                      barClassName={token.bgSolid}
                    />

                    <div className="flex items-center justify-between text-xs tabular-nums">
                      <span className="font-semibold text-foreground">
                        {formatIDR(goal.currentAmount, { masked })} ({proj.progressPct}%)
                      </span>
                      <span className="text-muted">
                        {proj.recommendedPerMonth > 0
                          ? `${formatIDR(proj.recommendedPerMonth, { compact: true, masked })}/mo`
                          : "Goal reached"}
                      </span>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </Tabs.Content>

        {/* D4: Impulse-Buy Cooldown Wishlist */}
        <Tabs.Content value="cooldown" className="space-y-3 outline-none">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-muted">
                {t(lang, "plan.wishlistHeader")}
              </span>
              {skippedTotal > 0 && (
                <p className="text-[11px] font-medium text-primary tabular-nums">
                  {formatIDR(skippedTotal, { compact: true, masked })} saved by skipping
                </p>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              {onOpenAffordability && (
                <Button variant="outline" size="sm" onClick={onOpenAffordability}>
                  <Icon name="shopping_bag" size={15} />
                  <span>{t(lang, "tools.affordCheck")}</span>
                </Button>
              )}
              <Button variant="tonal" size="sm" onClick={() => setWishSheetOpen(true)}>
                <Icon name="hourglass_top" size={16} />
                <span>{t(lang, "plan.parkItem")}</span>
              </Button>
            </div>
          </div>

          {wishlistItems.filter((w) => w.status === "cooling").length === 0 ? (
            <Card className="px-6 py-10 text-center text-xs leading-relaxed text-muted">
              {t(lang, "plan.wishlistEmpty")}
            </Card>
          ) : (
            <div className="space-y-2.5 lg:grid lg:grid-cols-2 lg:gap-3 lg:space-y-0">
              {wishlistItems
                .filter((w) => w.status === "cooling")
                .map((item) => {
                  const hoursLeft = Math.max(
                    0,
                    Math.ceil((item.unlockAt - nowMs) / 3_600_000)
                  );
                  const unlocked = hoursLeft === 0;
                  const bucketName =
                    bucketMap.get(item.bucketId)?.name ?? "Bucket";

                  return (
                    <Card key={item.id} className="space-y-3 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-foreground">
                            {item.name}
                          </p>
                          <p className="text-xs text-muted tabular-nums">
                            {formatIDR(item.amount, { masked })} · {bucketName}
                          </p>
                        </div>
                        <span
                          className={cn(
                            "rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tabular-nums",
                            unlocked
                              ? "border-primary/30 bg-primary/15 text-primary"
                              : "border-warning/30 bg-warning/15 text-warning"
                          )}
                        >
                          {unlocked ? t(lang, "plan.unlocked") : `${hoursLeft}h left`}
                        </span>
                      </div>

                      {item.links && item.links.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {item.links.slice(0, 5).map((rawLink, idx) => {
                            const { href, label } = formatStoreLinkLabel(rawLink, idx);
                            return (
                              <a
                                key={`${item.id}_link_${idx}`}
                                href={href}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-full border border-info/30 bg-info/10 px-2.5 py-1 text-[11px] font-semibold text-info transition-colors hover:bg-info/20"
                              >
                                <Icon name="open_in_new" size={12} />
                                <span>{label}</span>
                              </a>
                            );
                          })}
                        </div>
                      )}

                      <div className="flex gap-2">
                        <Button
                          variant="tonal"
                          size="sm"
                          className="flex-1"
                          onClick={async () => {
                            await resolveWishlistItem(item.id, "skipped");
                            void triggerHaptic("success");
                            onNotify(`Skipped ${item.name} and saved!`);
                          }}
                        >
                          <span>{t(lang, "plan.skipSave")}</span>
                        </Button>
                        <Button
                          variant="primary"
                          size="sm"
                          className="flex-1"
                          disabled={!unlocked}
                          onClick={async () => {
                            await resolveWishlistItem(item.id, "purchased", {
                              cycleKey: summary.cycle.cycleKey,
                              walletId: wallets[0]?.id ?? "w_ewallet",
                              date: getTodayISO(),
                            });
                            void triggerHaptic("success");
                            onNotify(`Logged purchase: ${item.name}`);
                          }}
                        >
                          <span>
                            {unlocked ? t(lang, "plan.buyLog") : t(lang, "plan.cooling")}
                          </span>
                        </Button>
                        <button
                          type="button"
                          aria-label={`Delete ${item.name}`}
                          onClick={() =>
                            setConfirmAction({
                              title: `Remove "${item.name}"?`,
                              description:
                                "This removes the item from your Cooldown Wishlist without counting it as saved.",
                              confirmLabel: "Remove",
                              run: async () => {
                                await deleteWishlistItem(item.id);
                                onNotify(`Removed "${item.name}"`);
                              },
                            })
                          }
                          className="inline-flex size-9 items-center justify-center rounded-full text-muted hover:text-danger cursor-pointer"
                        >
                          <Icon name="delete" size={16} />
                        </button>
                      </div>
                    </Card>
                  );
                })}
            </div>
          )}
        </Tabs.Content>

        {/* D5: IOU / Split-Bill Tracker */}
        <Tabs.Content value="ious" className="space-y-3 outline-none">
          <div className="grid grid-cols-2 gap-2.5">
            <Card className="p-4">
              <p className="text-[11px] text-muted">{t(lang, "plan.owedToMe")}</p>
              <p className="mt-0.5 text-base font-bold text-primary tabular-nums">
                {formatIDR(iouTotals.owedToMe, { compact: true, masked })}
              </p>
            </Card>
            <Card className="p-4 text-right">
              <p className="text-[11px] text-muted">{t(lang, "plan.iOwe")}</p>
              <p className="mt-0.5 text-base font-bold text-warning tabular-nums">
                {formatIDR(iouTotals.iOwe, { compact: true, masked })}
              </p>
            </Card>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted">
              {t(lang, "plan.iouLedger")}
            </span>
            <Button variant="tonal" size="sm" onClick={() => setIouSheetOpen(true)}>
              <Icon name="add" size={16} />
              <span>{t(lang, "plan.addIou")}</span>
            </Button>
          </div>

          {ious.length === 0 ? (
            <Card className="px-6 py-10 text-center text-xs leading-relaxed text-muted">
              {t(lang, "plan.iousEmpty")}
            </Card>
          ) : (
            <div className="space-y-2 lg:grid lg:grid-cols-2 lg:gap-3 lg:space-y-0">
              {ious.map((item) => (
                <Card
                  key={item.id}
                  className={cn(
                    "flex items-center justify-between gap-2 p-4",
                    item.status === "settled" && "opacity-55"
                  )}
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-foreground">
                      {item.person}
                    </p>
                    <p className="truncate text-xs text-muted tabular-nums">
                      {item.direction === "owed_to_me"
                        ? t(lang, "plan.owesYou")
                        : t(lang, "plan.youOwe")}{" "}
                      · {formatIDR(item.amount, { masked })} ·{" "}
                      {formatShortDate(item.date)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      variant={item.status === "settled" ? "outline" : "tonal"}
                      size="sm"
                      onClick={async () => {
                        await toggleSettleIOU(item.id);
                        void triggerHaptic("success");
                      }}
                    >
                      <span>
                        {item.status === "settled"
                          ? t(lang, "plan.settled")
                          : t(lang, "plan.settle")}
                      </span>
                    </Button>
                    <button
                      type="button"
                      aria-label="Delete IOU"
                      onClick={() =>
                        setConfirmAction({
                          title: `Delete IOU with ${item.person}?`,
                          description:
                            "This record will be removed from your IOU ledger permanently.",
                          confirmLabel: "Delete",
                          run: async () => {
                            await deleteIOU(item.id);
                            onNotify("IOU deleted");
                          },
                        })
                      }
                      className="inline-flex size-8 items-center justify-center rounded-full text-muted hover:text-danger cursor-pointer"
                    >
                      <Icon name="delete" size={16} />
                    </button>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </Tabs.Content>

        {/* B3: Recurring Bills & Subscriptions */}
        <Tabs.Content value="recurring" className="space-y-3 outline-none">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted">
              {t(lang, "plan.billsHeader")}
            </span>
            <Button variant="tonal" size="sm" onClick={() => openRecEditor()}>
              <Icon name="add" size={16} />
              <span>{t(lang, "plan.addBill")}</span>
            </Button>
          </div>

          {recurringRules.length === 0 ? (
            <Card className="px-6 py-10 text-center text-xs leading-relaxed text-muted">
              {t(lang, "plan.billsEmpty")}
            </Card>
          ) : (
            <div className="space-y-2.5 lg:grid lg:grid-cols-2 lg:gap-3 lg:space-y-0">
              {recurringRules.map((rule) => {
                const isDue = dueIds.has(rule.id);
                const bucketName = bucketMap.get(rule.bucketId)?.name ?? "Bucket";
                return (
                  <Card key={rule.id} className="flex items-center justify-between gap-2.5 p-4">
                    <button
                      type="button"
                      onClick={() => openRecEditor(rule)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left cursor-pointer"
                    >
                      <div className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-surface-high">
                        {rule.logoUrl ? (
                          <img
                            src={rule.logoUrl}
                            alt={rule.name}
                            className="size-full bg-white object-contain p-1"
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).style.display = "none";
                            }}
                          />
                        ) : (
                          <Icon
                            name={rule.icon || "event_repeat"}
                            size={18}
                            className="text-primary"
                          />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-semibold text-foreground">
                            {rule.name}
                          </span>
                          {isDue && (
                            <span className="rounded-full bg-warning/15 px-2 py-0.5 text-[10px] font-semibold text-warning">
                              {t(lang, "plan.due")}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-muted tabular-nums">
                          {formatIDR(rule.amount, { masked })} · {bucketName} ·{" "}
                          {rule.frequency === "monthly" ? `Day ${rule.dueDay}` : "Weekly"}
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center gap-1.5">
                      {isDue ? (
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={async () => {
                            await logRecurringRuleNow(
                              rule,
                              summary.cycle.cycleKey,
                              getTodayISO()
                            );
                            void triggerHaptic("success");
                            onNotify(`Logged ${rule.name}`);
                          }}
                        >
                          <span>{t(lang, "plan.log")}</span>
                        </Button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => toggleRecurringRule(rule.id)}
                          className={cn(
                            "rounded-full px-2.5 py-1 text-[11px] font-semibold cursor-pointer",
                            rule.active
                              ? "bg-primary/15 text-primary"
                              : "bg-surface-high text-muted"
                          )}
                        >
                          {rule.active ? t(lang, "plan.active") : t(lang, "plan.paused")}
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label={`Delete ${rule.name}`}
                        onClick={() =>
                          setConfirmAction({
                            title: `Delete "${rule.name}"?`,
                            description:
                              "Scheduled reminders for this recurring expense will stop.",
                            confirmLabel: "Delete",
                            run: async () => {
                              await deleteRecurringRule(rule.id);
                              onNotify(`Deleted "${rule.name}"`);
                            },
                          })
                        }
                        className="inline-flex size-8 items-center justify-center rounded-full text-muted hover:text-danger cursor-pointer"
                      >
                        <Icon name="delete" size={16} />
                      </button>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </Tabs.Content>
      </Tabs.Root>

      {/* Goal Editor Sheet */}
      <Sheet
        open={goalSheetOpen}
        onOpenChange={setGoalSheetOpen}
        title={editingGoal ? "Edit Savings Goal" : "New Savings Goal"}
      >
        <div className="space-y-4">
          <input
            type="text"
            value={goalName}
            onChange={(e) => setGoalName(e.target.value)}
            placeholder="Goal name (e.g., New Phone)"
            className="w-full rounded-2xl border border-border bg-surface-high px-3.5 py-2.5 text-sm outline-none"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              inputMode="numeric"
              value={goalTargetRaw}
              onChange={(e) => setGoalTargetRaw(e.target.value)}
              placeholder="Target (e.g., 5jt)"
              className="rounded-2xl border border-border bg-surface-high px-3.5 py-2.5 text-sm tabular-nums outline-none"
            />
            <input
              type="text"
              inputMode="numeric"
              value={goalCurrentRaw}
              onChange={(e) => setGoalCurrentRaw(e.target.value)}
              placeholder="Saved so far"
              className="rounded-2xl border border-border bg-surface-high px-3.5 py-2.5 text-sm tabular-nums outline-none"
            />
          </div>
          <input
            type="date"
            value={goalDate}
            onChange={(e) => setGoalDate(e.target.value)}
            className="w-full rounded-2xl border border-border bg-surface-high px-3.5 py-2.5 text-sm outline-none"
          />
          <div className="flex flex-wrap gap-2">
            {BUCKET_COLOR_LIST.map((c) => (
              <button
                key={c.key}
                type="button"
                onClick={() => setGoalColor(c.key)}
                className={cn(
                  "flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs cursor-pointer",
                  goalColor === c.key
                    ? cn(c.border, c.bgSoft, "text-foreground")
                    : "border-border bg-surface-high text-muted"
                )}
              >
                <span className={cn("size-2 rounded-full", c.bgSolid)} />
                <span>{c.label}</span>
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            {editingGoal && (
              <Button
                variant="danger"
                onClick={() =>
                  setConfirmAction({
                    title: `Delete "${editingGoal.name}"?`,
                    description:
                      "Your savings goal progress record will be removed permanently.",
                    confirmLabel: "Delete",
                    run: async () => {
                      await deleteSavingsGoal(editingGoal.id);
                      setGoalSheetOpen(false);
                      onNotify("Goal deleted");
                    },
                  })
                }
              >
                <Icon name="delete" size={18} />
              </Button>
            )}
            <Button variant="primary" className="flex-1" onClick={handleSaveGoal}>
              <span>Save Goal</span>
            </Button>
          </div>
        </div>
      </Sheet>

      {/* Fund Goal Sheet */}
      <Sheet
        open={Boolean(fundGoal)}
        onOpenChange={(open) => !open && setFundGoal(null)}
        title={`Fund ${fundGoal?.name ?? "Goal"}`}
      >
        <div className="space-y-4">
          <input
            type="text"
            inputMode="numeric"
            value={fundAmountRaw}
            onChange={(e) => setFundAmountRaw(e.target.value)}
            placeholder="Amount (e.g., 250rb)"
            className="w-full rounded-2xl border border-border bg-surface-high px-3.5 py-2.5 text-base font-bold tabular-nums outline-none"
          />
          <Button variant="primary" className="w-full" onClick={handleContributeGoal}>
            <span>Add to Goal</span>
          </Button>
        </div>
      </Sheet>

      {/* Wishlist Sheet */}
      <Sheet
        open={wishSheetOpen}
        onOpenChange={setWishSheetOpen}
        title="Park Impulse Purchase"
      >
        <div className="space-y-4">
          <input
            type="text"
            value={wishName}
            onChange={(e) => setWishName(e.target.value)}
            placeholder="Item name (e.g., Mechanical Keyboard)"
            className="w-full rounded-2xl border border-border bg-surface-high px-3.5 py-2.5 text-sm outline-none"
          />
          <input
            type="text"
            inputMode="numeric"
            value={wishAmountRaw}
            onChange={(e) => setWishAmountRaw(e.target.value)}
            placeholder="Price (e.g., 450rb)"
            className="w-full rounded-2xl border border-border bg-surface-high px-3.5 py-2.5 text-sm tabular-nums outline-none"
          />
          <select
            value={wishBucketId}
            onChange={(e) => setWishBucketId(e.target.value)}
            className="w-full rounded-2xl border border-border bg-surface-high px-3.5 py-2.5 text-sm outline-none"
          >
            {activeBuckets.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          <div className="grid grid-cols-4 gap-2">
            {COOLDOWN_CHOICES.map((c) => (
              <button
                key={c.hours}
                type="button"
                onClick={() => setWishHours(c.hours)}
                className={cn(
                  "rounded-2xl border py-2 text-xs font-semibold cursor-pointer",
                  wishHours === c.hours
                    ? "border-primary bg-primary/15 text-primary"
                    : "border-border bg-surface-high text-muted"
                )}
              >
                {c.label}
              </button>
            ))}
          </div>
          <input
            type="text"
            value={wishNote}
            onChange={(e) => setWishNote(e.target.value)}
            placeholder="Why do you want this? (optional)"
            className="w-full rounded-2xl border border-border bg-surface-high px-3.5 py-2.5 text-sm outline-none"
          />

          {/* Up to 5 E-Commerce / Store Links */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted">
                {t(lang, "plan.storeLinks")} ({wishLinks.length}/5)
              </span>
              {wishLinks.length < 5 && (
                <button
                  type="button"
                  onClick={() => setWishLinks((prev) => [...prev, ""])}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:opacity-80 cursor-pointer"
                >
                  <Icon name="add" size={14} />
                  <span>{t(lang, "plan.addLink")}</span>
                </button>
              )}
            </div>
            <div className="space-y-1.5">
              {wishLinks.map((lnk, idx) => (
                <div key={idx} className="flex items-center gap-1.5">
                  <input
                    type="url"
                    value={lnk}
                    onChange={(e) =>
                      setWishLinks((prev) =>
                        prev.map((v, i) => (i === idx ? e.target.value : v))
                      )
                    }
                    placeholder={`https://shopee.co.id/... (${idx + 1})`}
                    className="min-w-0 flex-1 rounded-2xl border border-border bg-surface-high px-3.5 py-2 text-xs text-foreground outline-none focus:border-primary"
                  />
                  {wishLinks.length > 1 && (
                    <button
                      type="button"
                      aria-label="Remove link"
                      onClick={() =>
                        setWishLinks((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="inline-flex size-8 shrink-0 items-center justify-center rounded-full text-muted hover:text-danger cursor-pointer"
                    >
                      <Icon name="close" size={16} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <Button variant="primary" className="w-full" onClick={handleAddWishlist}>
            <span>Start Cooldown Timer</span>
          </Button>
        </div>
      </Sheet>

      {/* IOU Sheet */}
      <Sheet open={iouSheetOpen} onOpenChange={setIouSheetOpen} title="Add IOU">
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setIouDirection("owed_to_me")}
              className={cn(
                "rounded-2xl border py-2 text-xs font-semibold cursor-pointer",
                iouDirection === "owed_to_me"
                  ? "border-primary bg-primary/15 text-primary"
                  : "border-border bg-surface-high text-muted"
              )}
            >
              Owed to Me
            </button>
            <button
              type="button"
              onClick={() => setIouDirection("i_owe")}
              className={cn(
                "rounded-2xl border py-2 text-xs font-semibold cursor-pointer",
                iouDirection === "i_owe"
                  ? "border-warning bg-warning/15 text-warning"
                  : "border-border bg-surface-high text-muted"
              )}
            >
              I Owe
            </button>
          </div>
          <input
            type="text"
            value={iouPerson}
            onChange={(e) => setIouPerson(e.target.value)}
            placeholder="Person name"
            className="w-full rounded-2xl border border-border bg-surface-high px-3.5 py-2.5 text-sm outline-none"
          />
          <input
            type="text"
            inputMode="numeric"
            value={iouAmountRaw}
            onChange={(e) => setIouAmountRaw(e.target.value)}
            placeholder="Amount (e.g., 75rb)"
            className="w-full rounded-2xl border border-border bg-surface-high px-3.5 py-2.5 text-sm tabular-nums outline-none"
          />
          <input
            type="text"
            value={iouNote}
            onChange={(e) => setIouNote(e.target.value)}
            placeholder="Optional note (e.g., Dinner split)"
            className="w-full rounded-2xl border border-border bg-surface-high px-3.5 py-2.5 text-sm outline-none"
          />
          <Button variant="primary" className="w-full" onClick={handleSaveIOU}>
            <span>Save IOU</span>
          </Button>
        </div>
      </Sheet>

      {/* Recurring Rule Sheet */}
      <Sheet
        open={recSheetOpen}
        onOpenChange={setRecSheetOpen}
        title={editingRec ? "Edit Recurring Bill" : "New Recurring Bill"}
      >
        <div className="space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="relative flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-border bg-surface-high">
              {recLogoUrl ? (
                <img
                  src={recLogoUrl}
                  alt={recName || "Logo"}
                  className="size-full bg-white object-contain p-1.5"
                />
              ) : (
                <Icon name="event_repeat" size={20} className="text-muted" />
              )}
              {recLogoUrl && (
                <button
                  type="button"
                  aria-label="Clear logo"
                  onClick={() => setRecLogoUrl("")}
                  className="absolute right-0.5 top-0.5 flex size-4 items-center justify-center rounded-full bg-black/70 text-white cursor-pointer"
                >
                  <Icon name="close" size={10} />
                </button>
              )}
            </div>
            <input
              type="text"
              value={recName}
              onChange={(e) => setRecName(e.target.value)}
              placeholder="Name (e.g., Netflix, Spotify, YouTube)"
              className="min-w-0 flex-1 rounded-2xl border border-border bg-surface-high px-3.5 py-2.5 text-sm outline-none focus:border-primary"
            />
          </div>

          {/* Online Brand Logo Suggestions */}
          {(brandSearching || brandSuggestions.length > 0) && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-muted">
                <span>{t(lang, "plan.onlineLogos")}</span>
                {brandSearching && (
                  <span className="inline-flex items-center gap-1 text-primary">
                    <Icon name="sync" size={12} className="animate-spin" />
                    <span>{t(lang, "plan.searchingLogos")}</span>
                  </span>
                )}
              </div>
              {brandSuggestions.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  {brandSuggestions.map((b) => {
                    const selected = recLogoUrl === b.logoUrl;
                    return (
                      <button
                        key={b.domain}
                        type="button"
                        onClick={() => {
                          void triggerHaptic("light");
                          setRecLogoUrl(b.logoUrl);
                        }}
                        className={cn(
                          "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer",
                          selected
                            ? "border-primary bg-primary/15 text-primary"
                            : "border-border bg-surface-high text-foreground hover:border-primary/40"
                        )}
                      >
                        <img
                          src={b.logoUrl}
                          alt={b.name}
                          className="size-4 rounded-full bg-white object-contain"
                        />
                        <span className="max-w-[96px] truncate">{b.name}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
          <input
            type="text"
            inputMode="numeric"
            value={recAmountRaw}
            onChange={(e) => setRecAmountRaw(e.target.value)}
            placeholder="Amount (e.g., 54990)"
            className="w-full rounded-2xl border border-border bg-surface-high px-3.5 py-2.5 text-sm tabular-nums outline-none"
          />
          <div className="grid grid-cols-2 gap-2">
            {(["monthly", "weekly"] as const).map((freq) => (
              <button
                key={freq}
                type="button"
                onClick={() => setRecFreq(freq)}
                className={cn(
                  "rounded-2xl border py-2 text-xs font-semibold capitalize cursor-pointer",
                  recFreq === freq
                    ? "border-primary bg-primary/15 text-primary"
                    : "border-border bg-surface-high text-muted"
                )}
              >
                {freq}
              </button>
            ))}
          </div>
          {recFreq === "monthly" && (
            <div className="flex items-center justify-between rounded-2xl border border-border bg-surface-high px-3.5 py-2">
              <span className="text-xs text-muted">Due day (1-31)</span>
              <NumericInput
                min={1}
                max={31}
                emptyFallback={1}
                value={recDueDay}
                onValueChange={setRecDueDay}
                aria-label="Recurring bill due day"
                className="w-14 rounded-xl border border-border bg-surface px-2 py-1 text-center text-xs font-semibold tabular-nums outline-none"
              />
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <select
              value={recBucketId}
              onChange={(e) => setRecBucketId(e.target.value)}
              className="rounded-2xl border border-border bg-surface-high px-3 py-2 text-xs outline-none"
            >
              {activeBuckets.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
            <select
              value={recWalletId}
              onChange={(e) => setRecWalletId(e.target.value)}
              className="rounded-2xl border border-border bg-surface-high px-3 py-2 text-xs outline-none"
            >
              {wallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>
          <Button variant="primary" className="w-full" onClick={handleSaveRec}>
            <span>Save Recurring Rule</span>
          </Button>
        </div>
      </Sheet>

      <ConfirmDialog
        open={Boolean(confirmAction)}
        onOpenChange={(o) => {
          if (!o) setConfirmAction(null);
        }}
        title={confirmAction?.title ?? ""}
        description={confirmAction?.description ?? ""}
        confirmLabel={confirmAction?.confirmLabel ?? "Delete"}
        tone="danger"
        onConfirm={async () => {
          await confirmAction?.run();
        }}
      />
    </div>
  );
}
