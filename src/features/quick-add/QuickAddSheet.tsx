import { useEffect, useMemo, useRef, useState } from "react";
import * as Switch from "@radix-ui/react-switch";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Icon } from "@/components/ui/Icon";
import {
  IconPicker,
  inferIconCategoryFromName,
} from "@/components/ui/IconPicker";
import { MagnifierCarousel } from "@/components/ui/MagnifierCarousel";
import { Sheet } from "@/components/ui/Sheet";
import { SlidingSegmentedControl } from "@/components/ui/SlidingSegmentedControl";
import {
  contributeToGoal,
  deleteTemplate,
  deleteTransaction,
  learnMerchantRule,
  previewAutoSplit,
  saveTransaction,
  upsertIOU,
  upsertTemplate,
} from "@/db/actions";
import { DEFAULT_FX_RATES } from "@/db/seed";
import type {
  AppSettings,
  Bucket,
  FXCurrency,
  MerchantRule,
  QuickTemplate,
  SavingsGoal,
  SubBucket,
  Transaction,
  TransactionType,
  Wallet,
} from "@/db/types";
import type { CycleSummary } from "@/lib/allocator";
import { scheduleGistAutoSync } from "@/lib/autoSync";
import { convertToIDR, formatIDR, parseIDRInput } from "@/lib/currency";
import { triggerHaptic } from "@/lib/haptics";
import { t } from "@/lib/i18n";
import { compressReceiptImage } from "@/lib/image";
import { extractLearnableKeyword, matchMerchantRule } from "@/lib/merchantRules";
import { parseNaturalExpense } from "@/lib/nlp";
import {
  matchBucketFromHint,
  matchWalletFromHint,
  scanReceipt,
} from "@/lib/ocr";
import { computePatunganSplit } from "@/lib/patungan";
import { captureVoiceTranscript, isVoiceInputAvailable } from "@/lib/speech";
import { BUCKET_COLOR_TOKENS } from "@/lib/tokens";
import type { SharedReceiptPayload } from "@/lib/updater";
import { cn, getTodayISO } from "@/lib/utils";

interface QuickAddSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialTab?: "expense" | "income" | "transfer";
  initialBucketId?: string;
  initialAmount?: number;
  initialNote?: string;
  editingTx?: Transaction | null;
  sharedReceipt?: SharedReceiptPayload | null;
  onConsumeSharedReceipt?: () => void;
  cycleKey: string;
  settings: AppSettings;
  activeBuckets: Bucket[];
  subBuckets: SubBucket[];
  wallets: Wallet[];
  templates: QuickTemplate[];
  merchantRules: MerchantRule[];
  savingsGoals?: SavingsGoal[];
  summary: CycleSummary;
  masked: boolean;
  onOpenCalculator?: () => void;
  onSaved: (msg: string) => void;
}

const PRESET_TAGS = ["food", "coffee", "work", "hangout", "bills"];
const FX_CURRENCIES: FXCurrency[] = ["IDR", "USD", "SGD", "MYR", "JPY", "EUR", "AUD"];

const NUMPAD_KEYS = [
  "7",
  "8",
  "9",
  "4",
  "5",
  "6",
  "1",
  "2",
  "3",
  "000",
  "0",
  "backspace",
] as const;

let cachedSpeechSupported: boolean | null = null;

export function QuickAddSheet(props: QuickAddSheetProps) {
  if (!props.open && !props.sharedReceipt) {
    return null;
  }
  return <QuickAddSheetInner {...props} />;
}

function QuickAddSheetInner({
  open,
  onOpenChange,
  initialTab = "expense",
  initialBucketId,
  initialAmount,
  initialNote,
  editingTx,
  sharedReceipt,
  onConsumeSharedReceipt,
  cycleKey,
  settings,
  activeBuckets,
  subBuckets,
  wallets,
  templates,
  merchantRules,
  savingsGoals = [],
  summary,
  masked,
  onOpenCalculator,
  onSaved,
}: QuickAddSheetProps) {
  const receiptInputRef = useRef<HTMLInputElement>(null);
  const processedSharedAtRef = useRef<number | null>(null);
  const lang = settings.language;
  const [linkedGoalId, setLinkedGoalId] = useState("");

  const [tab, setTab] = useState<"expense" | "income" | "transfer">(initialTab);
  const [expr, setExpr] = useState("");
  const [fxCurrency, setFxCurrency] = useState<FXCurrency>("IDR");
  const [foreignAmountRaw, setForeignAmountRaw] = useState("");
  const [bucketId, setBucketId] = useState(activeBuckets[0]?.id ?? "");
  const [subBucketId, setSubBucketId] = useState<string | undefined>(undefined);
  const [walletId, setWalletId] = useState(wallets[0]?.id ?? "");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(getTodayISO());
  const [tags, setTags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState("");

  // Smart NLP + Voice
  const [nlpInput, setNlpInput] = useState("");
  const [listening, setListening] = useState(false);

  // Receipt OCR
  const [receiptImage, setReceiptImage] = useState<string | undefined>(undefined);
  const [scanningOcr, setScanningOcr] = useState(false);
  const [ocrProgress, setOcrProgress] = useState<number | null>(null);
  const [ocrStatus, setOcrStatus] = useState<string | null>(null);
  const [zoomReceiptOpen, setZoomReceiptOpen] = useState(false);

  const [splitMode, setSplitMode] = useState(false);
  const [splitAmounts, setSplitAmounts] = useState<Record<string, string>>({});

  // Patungan (Split-Bill)
  const [patunganMode, setPatunganMode] = useState(false);
  const [patunganPeople, setPatunganPeople] = useState(2);
  const [patunganFriends, setPatunganFriends] = useState("");
  const [patunganCreateIou, setPatunganCreateIou] = useState(true);

  // Optional Admin Fee & Parkir Toggles
  const [showAdminFee, setShowAdminFee] = useState(false);
  const [adminFeeRaw, setAdminFeeRaw] = useState("");
  const [showParkingFee, setShowParkingFee] = useState(false);
  const [parkingFeeRaw, setParkingFeeRaw] = useState("");

  // Merchant Auto-Categorizer
  const [manualBucketPicked, setManualBucketPicked] = useState(false);
  const [matchedRuleBucket, setMatchedRuleBucket] = useState<string | null>(null);
  const [rememberRule, setRememberRule] = useState(true);

  const [autoSplitIncome, setAutoSplitIncome] = useState(true);
  const [incomeMode, setIncomeMode] = useState<"allowance" | "bonus">("allowance");
  const [deleteTxConfirmOpen, setDeleteTxConfirmOpen] = useState(false);
  const [pendingDeleteTpl, setPendingDeleteTpl] = useState<QuickTemplate | null>(null);
  const [transferKind, setTransferKind] = useState<"bucket" | "wallet">("bucket");
  const [toBucketId, setToBucketId] = useState(activeBuckets[1]?.id ?? activeBuckets[0]?.id ?? "");
  const [toWalletId, setToWalletId] = useState(wallets[1]?.id ?? wallets[0]?.id ?? "");
  const [saving, setSaving] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(
    () => cachedSpeechSupported ?? false
  );

  // Quick Suggestions Manager
  const [tplSheetOpen, setTplSheetOpen] = useState(false);
  const [tplName, setTplName] = useState("");
  const [tplAmountRaw, setTplAmountRaw] = useState("");
  const [tplIcon, setTplIcon] = useState("bolt");
  const [tplBucketId, setTplBucketId] = useState(activeBuckets[0]?.id ?? "");
  const [tplWalletId, setTplWalletId] = useState(wallets[0]?.id ?? "");
  const [showTplIcons, setShowTplIcons] = useState(false);

  useEffect(() => {
    if (cachedSpeechSupported !== null) return;
    isVoiceInputAvailable().then((ok) => {
      cachedSpeechSupported = ok;
      setSpeechSupported(ok);
    });
  }, []);

  const fxRates = useMemo(
    () => ({ ...DEFAULT_FX_RATES, ...(settings.fxRates ?? {}) }),
    [settings.fxRates]
  );

  const wasOpenRef = useRef(false);
  const receiptImageRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;

    setNlpInput("");
    setListening(false);
    setScanningOcr(false);
    setOcrProgress(null);
    setOcrStatus(null);
    setFxCurrency("IDR");
    setForeignAmountRaw("");
    setPatunganMode(false);
    setPatunganPeople(2);
    setPatunganFriends("");
    setPatunganCreateIou(true);
    setManualBucketPicked(false);
    setMatchedRuleBucket(null);
    setRememberRule(true);

    if (editingTx) {
      setExpr(String(editingTx.amount));
      setDate(editingTx.date);
      setNote(editingTx.note);
      setTags(editingTx.tags ?? []);
      setTagDraft("");
      setReceiptImage(editingTx.receiptImage);
      receiptImageRef.current = editingTx.receiptImage;
      setWalletId(editingTx.walletId);
      const hasAdmin = Boolean(editingTx.adminFee && editingTx.adminFee > 0);
      const hasParking = Boolean(editingTx.parkingFee && editingTx.parkingFee > 0);
      setShowAdminFee(hasAdmin);
      setAdminFeeRaw(hasAdmin ? String(editingTx.adminFee) : "");
      setShowParkingFee(hasParking);
      setParkingFeeRaw(hasParking ? String(editingTx.parkingFee) : "");

      if (editingTx.type === "expense") {
        setTab("expense");
        if (editingTx.splits && editingTx.splits.length > 0) {
          setSplitMode(true);
          const nextSplits: Record<string, string> = {};
          for (const s of editingTx.splits) {
            nextSplits[s.bucketId] = String(s.amount);
          }
          setSplitAmounts(nextSplits);
          setBucketId(editingTx.splits[0].bucketId);
        } else {
          setSplitMode(false);
          setSplitAmounts({});
          setBucketId(editingTx.bucketId ?? activeBuckets[0]?.id ?? "");
          setSubBucketId(editingTx.subBucketId);
        }
      } else if (editingTx.type === "extra_income") {
        setTab("income");
        setIncomeMode(editingTx.countsTowardAllowance ? "allowance" : "bonus");
        setAutoSplitIncome(Boolean(editingTx.autoSplitIncome));
        setBucketId(editingTx.bucketId ?? activeBuckets[0]?.id ?? "");
      } else {
        setTab("transfer");
        if (editingTx.type === "wallet_transfer") {
          setTransferKind("wallet");
          setToWalletId(editingTx.toWalletId ?? wallets[1]?.id ?? "");
        } else {
          setTransferKind("bucket");
          setBucketId(editingTx.fromBucketId ?? activeBuckets[0]?.id ?? "");
          setToBucketId(editingTx.toBucketId ?? activeBuckets[1]?.id ?? "");
        }
      }
      return;
    }

    setTab(initialTab);
    setExpr(initialAmount && initialAmount > 0 ? String(initialAmount) : "");
    setNote(initialNote ?? "");
    setLinkedGoalId("");
    setTags([]);
    setTagDraft("");
    const initialSharedReceipt = sharedReceipt?.dataUrl;
    setReceiptImage(initialSharedReceipt);
    receiptImageRef.current = initialSharedReceipt;
    setDate(getTodayISO());
    setSplitMode(false);
    setSplitAmounts({});
    setAutoSplitIncome(true);
    setIncomeMode("allowance");
    setDeleteTxConfirmOpen(false);
    setPendingDeleteTpl(null);
    setTransferKind("bucket");
    setShowAdminFee(false);
    setAdminFeeRaw("");
    setShowParkingFee(false);
    setParkingFeeRaw("");

    const preferredBucket =
      settings.defaultQuickAddBucketId &&
      activeBuckets.some((b) => b.id === settings.defaultQuickAddBucketId)
        ? settings.defaultQuickAddBucketId
        : undefined;
    const defaultBucket =
      initialBucketId ?? preferredBucket ?? activeBuckets[0]?.id ?? "";
    const preferredWallet =
      settings.defaultQuickAddWalletId &&
      wallets.some((w) => w.id === settings.defaultQuickAddWalletId)
        ? settings.defaultQuickAddWalletId
        : undefined;
    const defaultWallet = preferredWallet ?? wallets[0]?.id ?? "";

    setBucketId(defaultBucket);
    setSubBucketId(undefined);
    setWalletId(defaultWallet);
    setToBucketId(
      activeBuckets.find((b) => b.id !== defaultBucket)?.id ?? defaultBucket
    );
    setToWalletId(
      wallets.find((w) => w.id !== defaultWallet)?.id ?? defaultWallet
    );
  }, [
    open,
    editingTx,
    initialTab,
    initialBucketId,
    initialAmount,
    initialNote,
    activeBuckets,
    wallets,
    settings.defaultQuickAddBucketId,
    settings.defaultQuickAddWalletId,
  ]);

  const parsedAmount = useMemo(() => {
    if (fxCurrency !== "IDR") {
      const foreignVal = Number.parseFloat(foreignAmountRaw.replace(",", ".")) || 0;
      return convertToIDR(foreignVal, fxCurrency, fxRates);
    }
    return parseIDRInput(expr);
  }, [fxCurrency, foreignAmountRaw, fxRates, expr]);

  const parsedAdminFee = useMemo(
    () => (showAdminFee ? parseIDRInput(adminFeeRaw) : 0),
    [showAdminFee, adminFeeRaw]
  );

  const parsedParkingFee = useMemo(
    () => (showParkingFee ? parseIDRInput(parkingFeeRaw) : 0),
    [showParkingFee, parkingFeeRaw]
  );

  const bucketRemainingMap = useMemo(
    () => new Map(summary.bucketStats.map((s) => [s.bucket.id, s.remaining])),
    [summary.bucketStats]
  );

  const availableSubBuckets = useMemo(
    () =>
      subBuckets
        .filter((s) => s.bucketId === bucketId)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [subBuckets, bucketId]
  );

  const incomePreview = useMemo(
    () => previewAutoSplit(parsedAmount, activeBuckets),
    [parsedAmount, activeBuckets]
  );

  const splitSum = useMemo(
    () =>
      Object.values(splitAmounts).reduce((sum, raw) => sum + parseIDRInput(raw), 0),
    [splitAmounts]
  );

  const patunganSplit = useMemo(
    () => computePatunganSplit(parsedAmount, patunganPeople),
    [parsedAmount, patunganPeople]
  );

  const selectedBucketStat = useMemo(
    () => summary.bucketStats.find((s) => s.bucket.id === bucketId) ?? null,
    [summary.bucketStats, bucketId]
  );

  const projectedTodaySpend = useMemo(() => {
    if (!selectedBucketStat?.dailyLimit) return 0;
    const today = getTodayISO();
    const editingTodayDelta =
      editingTx &&
      editingTx.type === "expense" &&
      editingTx.bucketId === bucketId &&
      editingTx.date === today
        ? editingTx.amount
        : 0;
    const pendingSpend =
      tab === "expense" && !splitMode
        ? patunganMode
          ? patunganSplit.myShare
          : parsedAmount
        : 0;
    return Math.max(
      0,
      selectedBucketStat.todaySpent - editingTodayDelta + pendingSpend
    );
  }, [
    selectedBucketStat,
    editingTx,
    bucketId,
    tab,
    splitMode,
    patunganMode,
    patunganSplit.myShare,
    parsedAmount,
  ]);

  const learnableKeyword = useMemo(
    () => extractLearnableKeyword(note),
    [note]
  );

  const handleNoteChange = (nextNote: string) => {
    setNote(nextNote);
    if (
      tab !== "expense" ||
      editingTx ||
      splitMode ||
      manualBucketPicked
    ) {
      return;
    }
    const matched = matchMerchantRule(nextNote, merchantRules);
    if (matched) {
      setBucketId(matched.bucketId);
      setSubBucketId(matched.subBucketId);
      if (matched.walletId) setWalletId(matched.walletId);
      const bName = activeBuckets.find((b) => b.id === matched.bucketId)?.name ?? null;
      setMatchedRuleBucket(bName);
    } else {
      setMatchedRuleBucket(null);
    }
  };

  const handleKeyPress = (key: (typeof NUMPAD_KEYS)[number] | "+") => {
    void triggerHaptic("light");
    if (key === "backspace") {
      setExpr((prev) => prev.slice(0, -1));
      return;
    }
    if (key === "+") {
      setExpr((prev) => {
        if (!prev || prev.endsWith("+")) return prev;
        return `${prev}+`;
      });
      return;
    }
    if (key === "000") {
      setExpr((prev) => {
        if (!prev || prev.endsWith("+")) return prev;
        return prev.length >= 15 ? prev : `${prev}000`;
      });
      return;
    }
    setExpr((prev) => {
      if (prev.length >= 15) return prev;
      if (prev === "0") return key;
      return `${prev}${key}`;
    });
  };

  const openTemplatesManager = () => {
    setTplName(note.trim());
    setTplAmountRaw(parsedAmount > 0 ? String(parsedAmount) : "");
    setTplIcon("bolt");
    setTplBucketId(bucketId || activeBuckets[0]?.id || "");
    setTplWalletId(walletId || wallets[0]?.id || "");
    setShowTplIcons(false);
    setTplSheetOpen(true);
  };

  const applyTemplate = (tpl: QuickTemplate) => {
    setFxCurrency("IDR");
    setTab("expense");
    setSplitMode(false);
    setExpr(String(tpl.amount));
    setBucketId(tpl.bucketId);
    setSubBucketId(tpl.subBucketId);
    setWalletId(tpl.walletId);
    setNote(tpl.name);
  };

  const liveNlpPreview = useMemo(() => {
    const trimmed = nlpInput.trim();
    if (trimmed.length < 3) return null;
    return parseNaturalExpense(trimmed, activeBuckets, subBuckets, wallets);
  }, [nlpInput, activeBuckets, subBuckets, wallets]);

  const toWalletObj = useMemo(
    () => wallets.find((w) => w.id === toWalletId),
    [wallets, toWalletId]
  );
  const fromWalletObj = useMemo(
    () => wallets.find((w) => w.id === walletId),
    [wallets, walletId]
  );
  const defaultSavingsBucket = useMemo(
    () => activeBuckets.find((b) => b.isSavingsBucket) ?? null,
    [activeBuckets]
  );
  const isDirectSavingsTransfer = Boolean(
    tab === "transfer" &&
      transferKind === "wallet" &&
      toWalletObj?.isSavingsWallet &&
      !fromWalletObj?.isSavingsWallet
  );

  const applyNaturalText = (rawText: string) => {
    if (!rawText.trim()) return;
    const parsed = parseNaturalExpense(rawText, activeBuckets, subBuckets, wallets);
    setFxCurrency("IDR");
    if (parsed.type === "wallet_transfer" && parsed.walletId && parsed.toWalletId) {
      setTab("transfer");
      setTransferKind("wallet");
      setWalletId(parsed.walletId);
      setToWalletId(parsed.toWalletId);
    } else {
      setTab(parsed.type === "extra_income" ? "income" : "expense");
      if (parsed.type === "extra_income" && parsed.bucketId) {
        setAutoSplitIncome(false);
      }
      if (parsed.bucketId) setBucketId(parsed.bucketId);
      if (parsed.subBucketId) setSubBucketId(parsed.subBucketId);
      if (parsed.walletId) setWalletId(parsed.walletId);
    }
    if (parsed.amount > 0) setExpr(String(parsed.amount));
    if (parsed.note) setNote(parsed.note);
    if (parsed.tags.length > 0) {
      setTags((prev) => Array.from(new Set([...prev, ...parsed.tags])));
    }
    setOcrStatus("Parsed smart input");
  };

  const handleQuickSaveNlp = async () => {
    if (!liveNlpPreview || liveNlpPreview.amount <= 0 || saving) return;
    setSaving(true);
    try {
      const targetWalletId =
        liveNlpPreview.walletId ?? walletId ?? wallets[0]?.id ?? "";
      const targetBucketId =
        liveNlpPreview.bucketId ?? bucketId ?? activeBuckets[0]?.id ?? "";

      await saveTransaction({
        cycleKey,
        date,
        type: liveNlpPreview.type,
        amount: liveNlpPreview.amount,
        bucketId:
          liveNlpPreview.type === "expense"
            ? targetBucketId
            : liveNlpPreview.type === "extra_income" && !autoSplitIncome
              ? targetBucketId
              : undefined,
        subBucketId:
          liveNlpPreview.type === "expense" ? liveNlpPreview.subBucketId : undefined,
        autoSplitIncome:
          liveNlpPreview.type === "extra_income" ? !liveNlpPreview.bucketId : undefined,
        walletId: targetWalletId,
        toWalletId:
          liveNlpPreview.type === "wallet_transfer"
            ? liveNlpPreview.toWalletId
            : undefined,
        note: liveNlpPreview.note,
        tags: liveNlpPreview.tags,
      });

      void triggerHaptic("success");
      scheduleGistAutoSync();
      onOpenChange(false);
      onSaved(
        liveNlpPreview.type === "wallet_transfer"
          ? `Transferred ${formatIDR(liveNlpPreview.amount, { compact: true })}`
          : `Saved ${liveNlpPreview.note || formatIDR(liveNlpPreview.amount, { compact: true })}`
      );
    } finally {
      setSaving(false);
    }
  };
  };

  const handleVoiceCapture = async () => {
    if (!speechSupported || listening) return;
    setListening(true);
    try {
      const transcript = await captureVoiceTranscript("id-ID");
      if (transcript) {
        setNlpInput(transcript);
        applyNaturalText(transcript);
      }
    } catch (err) {
      setOcrStatus(err instanceof Error ? err.message : "Voice input failed");
    } finally {
      setListening(false);
    }
  };

  const runReceiptOcr = async (
    image: { dataUrl: string; base64: string; mimeType: string },
    opts?: { overwriteNote?: boolean }
  ) => {
    setScanningOcr(true);
    setOcrProgress(0);
    setReceiptImage(image.dataUrl);
    receiptImageRef.current = image.dataUrl;
    setOcrStatus(
      settings.ocrEngine === "gemini" && settings.geminiApiKey
        ? "Analyzing receipt with Gemini Vision..."
        : "Scanning receipt offline..."
    );

    try {
      const res = await scanReceipt(image, {
        engine: settings.ocrEngine ?? "offline",
        geminiApiKey: settings.geminiApiKey,
        context: {
          walletNames: wallets.map((w) => w.name),
          bucketNames: activeBuckets.map((b) => b.name),
        },
        onProgress: (pct) => setOcrProgress(pct),
      });

      setFxCurrency("IDR");
      setSplitMode(false);

      const srcWalletId = matchWalletFromHint(res.sourceBank, wallets);
      const dstWalletId = matchWalletFromHint(res.destinationBank, wallets);
      const isWalletTransfer =
        res.transactionType === "wallet_transfer" &&
        Boolean(srcWalletId && dstWalletId && srcWalletId !== dstWalletId);

      if (isWalletTransfer && srcWalletId && dstWalletId) {
        setTab("transfer");
        setTransferKind("wallet");
        setWalletId(srcWalletId);
        setToWalletId(dstWalletId);
      } else if (res.transactionType === "income") {
        setTab("income");
        const resolvedIncomeWallet = dstWalletId ?? srcWalletId;
        if (resolvedIncomeWallet) {
          setWalletId(resolvedIncomeWallet);
        }
      } else {
        setTab("expense");
        if (srcWalletId) {
          setWalletId(srcWalletId);
        }

        const matchedRule = res.merchant
          ? matchMerchantRule(res.merchant, merchantRules)
          : null;
        if (matchedRule) {
          setBucketId(matchedRule.bucketId);
          setSubBucketId(matchedRule.subBucketId);
          setMatchedRuleBucket(
            activeBuckets.find((b) => b.id === matchedRule.bucketId)?.name ?? null
          );
          if (!srcWalletId && matchedRule.walletId) {
            setWalletId(matchedRule.walletId);
          }
        } else {
          const bucketFromHint = matchBucketFromHint(res.suggestedBucket, activeBuckets);
          if (bucketFromHint) {
            setBucketId(bucketFromHint);
            setSubBucketId(undefined);
          } else if (res.suggestedKeyword || res.merchant) {
            const hint = parseNaturalExpense(
              res.suggestedKeyword || res.merchant,
              activeBuckets,
              subBuckets,
              wallets
            );
            if (hint.bucketId) setBucketId(hint.bucketId);
            if (hint.subBucketId) setSubBucketId(hint.subBucketId);
          }
        }
      }

      if (res.amount > 0) setExpr(String(res.amount));
      if (res.adminFee && res.adminFee > 0) {
        setShowAdminFee(true);
        setAdminFeeRaw(String(Math.round(res.adminFee)));
      }
      if (res.merchant && (opts?.overwriteNote || !note.trim())) {
        setNote(res.merchant);
      }
      if (res.date) setDate(res.date);

      const engineLabel =
        res.engineUsed === "gemini" ? "Gemini Vision" : "Offline OCR";
      const bankLabel =
        wallets.find((w) => w.id === (srcWalletId ?? dstWalletId))?.name ??
        res.sourceBank;
      const feeSuffix = res.adminFee
        ? ` (incl. ${formatIDR(res.adminFee)} fee)`
        : "";

      if (res.amount > 0) {
        setOcrStatus(
          bankLabel
            ? `${engineLabel} · ${bankLabel} · ${formatIDR(res.amount)}${feeSuffix}`
            : `${engineLabel} · ${formatIDR(res.amount)}${feeSuffix}`
        );
      } else {
        setOcrStatus(`Attached receipt (${engineLabel} found no total)`);
      }
    } catch (err) {
      setOcrStatus(err instanceof Error ? err.message : "OCR scan failed");
    } finally {
      setScanningOcr(false);
      setOcrProgress(null);
    }
  };

  useEffect(() => {
    if (!open || !sharedReceipt) return;
    if (processedSharedAtRef.current === sharedReceipt.receivedAt) return;
    processedSharedAtRef.current = sharedReceipt.receivedAt;
    onConsumeSharedReceipt?.();
    void runReceiptOcr(sharedReceipt, { overwriteNote: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, sharedReceipt]);

  const handleReceiptSelected = async (file: File) => {
    setScanningOcr(true);
    setOcrProgress(0);
    setOcrStatus("Compressing receipt...");
    try {
      const compressed = await compressReceiptImage(file);
      await runReceiptOcr(compressed, { overwriteNote: false });
    } catch (err) {
      setOcrStatus(err instanceof Error ? err.message : "OCR scan failed");
      setScanningOcr(false);
      setOcrProgress(null);
    }
  };

  const canSubmit = useMemo(() => {
    if (parsedAmount <= 0) return false;
    if (tab === "expense") {
      if (splitMode) {
        return (
          splitSum === parsedAmount &&
          Object.values(splitAmounts).some((v) => parseIDRInput(v) > 0)
        );
      }
      return Boolean(bucketId && walletId);
    }
    if (tab === "income") {
      return Boolean(walletId && (autoSplitIncome || bucketId));
    }
    if (transferKind === "bucket") {
      return Boolean(bucketId && toBucketId && bucketId !== toBucketId);
    }
    return Boolean(walletId && toWalletId && walletId !== toWalletId);
  }, [
    parsedAmount,
    tab,
    splitMode,
    splitSum,
    splitAmounts,
    bucketId,
    walletId,
    autoSplitIncome,
    transferKind,
    toBucketId,
    toWalletId,
  ]);

  const handleSave = async () => {
    if (!canSubmit) return;
    setSaving(true);
    try {
      let type: TransactionType = "expense";
      if (tab === "income") type = "extra_income";
      if (tab === "transfer") {
        type = transferKind === "bucket" ? "bucket_transfer" : "wallet_transfer";
      }

      const splits =
        type === "expense" && splitMode
          ? activeBuckets
              .map((b) => ({
                bucketId: b.id,
                amount: parseIDRInput(splitAmounts[b.id] ?? ""),
              }))
              .filter((s) => s.amount > 0)
          : undefined;

      let finalNote = note.trim();
      if (fxCurrency !== "IDR" && foreignAmountRaw.trim()) {
        const fxTag = `[${fxCurrency} ${foreignAmountRaw.trim()}]`;
        if (!finalNote.includes(fxTag)) {
          finalNote = finalNote ? `${finalNote} ${fxTag}` : fxTag;
        }
      }

      const isPatunganExpense = type === "expense" && patunganMode && !splitMode;
      const savedAmount = isPatunganExpense ? patunganSplit.myShare : parsedAmount;
      if (isPatunganExpense) {
        const pTag = `[Patungan /${patunganSplit.people}]`;
        if (!finalNote.includes(pTag)) {
          finalNote = finalNote ? `${finalNote} ${pTag}` : `Split Bill ${pTag}`;
        }
      }

      await saveTransaction({
        id: editingTx?.id,
        createdAt: editingTx?.createdAt,
        cycleKey,
        date,
        type,
        amount: savedAmount,
        bucketId:
          type === "expense" && !splitMode
            ? bucketId
            : type === "extra_income" &&
                incomeMode === "bonus" &&
                !autoSplitIncome
              ? bucketId
              : undefined,
        subBucketId: type === "expense" && !splitMode ? subBucketId : undefined,
        splits,
        autoSplitIncome:
          type === "extra_income" && incomeMode === "bonus"
            ? autoSplitIncome
            : undefined,
        countsTowardAllowance:
          type === "extra_income" ? incomeMode === "allowance" : undefined,
        fromBucketId: type === "bucket_transfer" ? bucketId : undefined,
        toBucketId: type === "bucket_transfer" ? toBucketId : undefined,
        walletId,
        toWalletId: type === "wallet_transfer" ? toWalletId : undefined,
        adminFee:
          (type === "expense" || type === "wallet_transfer") && parsedAdminFee > 0
            ? parsedAdminFee
            : undefined,
        parkingFee:
          type === "expense" && parsedParkingFee > 0 ? parsedParkingFee : undefined,
        note: finalNote,
        tags,
        receiptImage: receiptImage ?? receiptImageRef.current,
      });

      if (
        isPatunganExpense &&
        patunganCreateIou &&
        patunganSplit.othersShare > 0
      ) {
        const friendLabel =
          patunganFriends.trim() ||
          `Split Bill (${patunganSplit.people - 1} friends)`;
        await upsertIOU({
          person: friendLabel,
          amount: patunganSplit.othersShare,
          direction: "owed_to_me",
          note: note.trim() || "Patungan",
          date,
          status: "open",
        });
      }

      if (
        type === "expense" &&
        !splitMode &&
        rememberRule &&
        note.trim().length >= 3 &&
        bucketId
      ) {
        await learnMerchantRule({
          note: note.trim(),
          bucketId,
          subBucketId,
          walletId,
        });
      }

      const selectedBucketObj = activeBuckets.find((b) => b.id === bucketId);
      const didContributeGoal =
        !editingTx &&
        Boolean(linkedGoalId) &&
        ((type === "expense" &&
          !splitMode &&
          Boolean(selectedBucketObj?.isSavingsBucket)) ||
          (type === "wallet_transfer" && isDirectSavingsTransfer));
      if (didContributeGoal) {
        await contributeToGoal(linkedGoalId, savedAmount);
      }

      void triggerHaptic("success");
      scheduleGistAutoSync();
      onOpenChange(false);
      onSaved(
        isPatunganExpense
          ? `Logged your ${formatIDR(savedAmount, { compact: true })} share + IOU`
          : type === "wallet_transfer" && isDirectSavingsTransfer
            ? didContributeGoal
              ? `Saved ${formatIDR(savedAmount, { compact: true })} to bank, Savings & goal!`
              : `Transferred & logged ${formatIDR(savedAmount, { compact: true })} to Savings!`
            : didContributeGoal
              ? `Saved ${formatIDR(savedAmount, { compact: true })} & credited goal`
              : editingTx
                ? "Transaction updated"
                : "Transaction saved"
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editingTx) return;
    await deleteTransaction(editingTx.id);
    scheduleGistAutoSync();
    onOpenChange(false);
    onSaved("Transaction deleted");
  };

  return (
    <>
      <Sheet
        open={open}
        onOpenChange={onOpenChange}
        title={editingTx ? t(lang, "quickAdd.editTitle") : t(lang, "quickAdd.title")}
        headerRight={
          <div className="flex items-center gap-1">
            {onOpenCalculator && (
              <button
                type="button"
                aria-label={t(lang, "tools.calculator")}
                onClick={() => {
                  void triggerHaptic("light");
                  onOpenCalculator();
                }}
                className="inline-flex size-9 items-center justify-center rounded-full text-muted hover:bg-surface-high hover:text-foreground cursor-pointer"
              >
                <Icon name="calculate" size={19} />
              </button>
            )}
            {editingTx && (
              <button
                type="button"
                aria-label="Delete transaction"
                onClick={() => setDeleteTxConfirmOpen(true)}
                className="inline-flex size-9 items-center justify-center rounded-full text-danger hover:bg-danger/15 cursor-pointer"
              >
                <Icon name="delete" size={20} />
              </button>
            )}
          </div>
        }
      >
        <div className="space-y-3.5">
          <SlidingSegmentedControl
            value={tab}
            onChange={setTab}
            options={[
              { id: "expense", label: t(lang, "tab.expense") },
              { id: "income", label: t(lang, "tab.income") },
              { id: "transfer", label: t(lang, "tab.transfer") },
            ]}
          />

          {/* Smart NLP + Voice + Receipt OCR Bar */}
          {!editingTx && (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5">
                <div className="flex min-w-0 flex-1 items-center gap-1.5 rounded-2xl border border-border bg-surface-high px-3 py-2 focus-within:border-primary">
                  <Icon name="auto_awesome" size={16} className="text-primary shrink-0" />
                  <input
                    type="text"
                    value={nlpInput}
                    onChange={(e) => setNlpInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        applyNaturalText(nlpInput);
                      }
                    }}
                    placeholder={t(lang, "quickAdd.nlpPlaceholder")}
                    className="min-w-0 flex-1 bg-transparent text-xs text-foreground outline-none placeholder:text-muted"
                  />
                  {nlpInput.trim() && (
                    <button
                      type="button"
                      onClick={() => applyNaturalText(nlpInput)}
                      className="rounded-lg bg-primary/15 px-2 py-0.5 text-[11px] font-semibold text-primary cursor-pointer"
                    >
                      {t(lang, "quickAdd.nlpFill")}
                    </button>
                  )}
                </div>

                {speechSupported && (
                  <button
                    type="button"
                    aria-label="Voice input"
                    onClick={handleVoiceCapture}
                    className={cn(
                      "flex size-9 shrink-0 items-center justify-center rounded-2xl border transition-colors cursor-pointer",
                      listening
                        ? "border-danger bg-danger/15 text-danger animate-pulse"
                        : "border-border bg-surface-high text-muted hover:text-foreground"
                    )}
                  >
                    <Icon name="mic" size={18} />
                  </button>
                )}

                <input
                  ref={receiptInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleReceiptSelected(file);
                    e.target.value = "";
                  }}
                />
                <button
                  type="button"
                  aria-label="Scan receipt photo"
                  disabled={scanningOcr}
                  onClick={() => receiptInputRef.current?.click()}
                  className="flex size-9 shrink-0 items-center justify-center rounded-2xl border border-border bg-surface-high text-muted hover:text-foreground disabled:opacity-50 cursor-pointer"
                >
                  <Icon name="photo_camera" size={18} />
                </button>
              </div>

              {/* Live Natural Sentence Preview + 1-Tap Quick Save */}
              {liveNlpPreview && liveNlpPreview.amount > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-primary/30 bg-primary/8 px-3 py-2 text-[11px]">
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <span className="rounded-full bg-primary/15 px-2 py-0.5 font-bold text-primary tabular-nums">
                      {formatIDR(liveNlpPreview.amount, { compact: true })}
                    </span>
                    {liveNlpPreview.note && (
                      <span className="rounded-full bg-surface px-2 py-0.5 font-medium text-foreground">
                        {liveNlpPreview.note}
                      </span>
                    )}
                    {liveNlpPreview.walletId && (
                      <span className="rounded-full bg-surface px-2 py-0.5 text-muted">
                        {wallets.find((w) => w.id === liveNlpPreview.walletId)?.name}
                        {liveNlpPreview.type === "wallet_transfer" && liveNlpPreview.toWalletId
                          ? ` -> ${wallets.find((w) => w.id === liveNlpPreview.toWalletId)?.name}`
                          : ""}
                      </span>
                    )}
                    {liveNlpPreview.bucketId && liveNlpPreview.type !== "wallet_transfer" && (
                      <span className="rounded-full bg-surface px-2 py-0.5 text-muted">
                        {activeBuckets.find((b) => b.id === liveNlpPreview.bucketId)?.name}
                        {liveNlpPreview.subBucketId
                          ? ` / ${subBuckets.find((s) => s.id === liveNlpPreview.subBucketId)?.name}`
                          : ""}
                      </span>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => applyNaturalText(nlpInput)}
                      className="rounded-full border border-border bg-surface px-2.5 py-1 font-semibold text-foreground hover:bg-surface-high cursor-pointer"
                    >
                      {t(lang, "quickAdd.nlpFill")}
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleQuickSaveNlp()}
                      className="inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-1 font-semibold text-on-primary hover:opacity-90 disabled:opacity-50 cursor-pointer"
                    >
                      <Icon name="check" size={13} />
                      <span>{t(lang, "quickAdd.nlpQuickSave")}</span>
                    </button>
                  </div>
                </div>
              )}

              {(ocrStatus || receiptImage) && (
                <div className="flex items-center justify-between gap-2 rounded-2xl border border-border bg-surface-high px-3 py-2 text-xs">
                  <div className="flex min-w-0 items-center gap-2">
                    {receiptImage && (
                      <button
                        type="button"
                        onClick={() => setZoomReceiptOpen(true)}
                        className="shrink-0 overflow-hidden rounded-lg border border-border cursor-pointer"
                      >
                        <img
                          src={receiptImage}
                          alt="Receipt thumbnail"
                          className="size-8 object-cover"
                        />
                      </button>
                    )}
                    <span className="truncate text-muted">
                      {scanningOcr && ocrProgress !== null
                        ? `${ocrStatus} ${ocrProgress}%`
                        : ocrStatus ?? "Receipt attached"}
                    </span>
                  </div>
                  {receiptImage && (
                    <button
                      type="button"
                      aria-label="Remove receipt"
                      onClick={() => {
                        setReceiptImage(undefined);
                        receiptImageRef.current = undefined;
                        setOcrStatus(null);
                      }}
                      className="text-muted hover:text-danger cursor-pointer"
                    >
                      <Icon name="close" size={16} />
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Note + Date Row (top priority so every entry is clearly titled) */}
          <div className="grid grid-cols-5 gap-2">
            <input
              type="text"
              value={note}
              onChange={(e) => handleNoteChange(e.target.value)}
              placeholder={t(lang, "quickAdd.notePlaceholder")}
              className="col-span-3 min-w-0 rounded-2xl border border-border bg-surface-high px-3.5 py-2.5 text-xs text-foreground outline-none focus:border-primary"
            />
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="col-span-2 min-w-0 rounded-2xl border border-border bg-surface-high px-3 py-2.5 text-xs text-foreground outline-none focus:border-primary"
            />
          </div>

          {/* 1-Tap Templates Strip (right below Note + Date) */}
          {tab === "expense" && !editingTx && (
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
              {templates.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => applyTemplate(tpl)}
                  className="flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-surface-high px-3 py-1.5 text-xs font-medium text-foreground hover:border-primary/40 cursor-pointer"
                >
                  <Icon name={tpl.icon} size={15} className="text-primary" />
                  <span>{tpl.name}</span>
                  <span className="text-muted tabular-nums">
                    {formatIDR(tpl.amount, { compact: true })}
                  </span>
                </button>
              ))}
              <button
                type="button"
                onClick={openTemplatesManager}
                className="flex shrink-0 items-center gap-1 rounded-full border border-dashed border-primary/45 bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/15 cursor-pointer"
              >
                <Icon name="add" size={14} />
                <span>
                  {templates.length > 0
                    ? t(lang, "quickAdd.editSuggestions")
                    : t(lang, "quickAdd.addSuggestion")}
                </span>
              </button>
            </div>
          )}

          {/* Amount Display + Currency Toggle */}
          <div className="rounded-3xl border border-border bg-surface-high px-4 py-3 text-center">
            <div className="flex items-center justify-between text-[11px] text-muted">
              <div className="flex items-center gap-1.5">
                <select
                  aria-label="Entry currency"
                  value={fxCurrency}
                  onChange={(e) => {
                    setFxCurrency(e.target.value as FXCurrency);
                    setForeignAmountRaw("");
                  }}
                  className="rounded-full border border-border bg-surface px-2 py-0.5 text-[11px] font-semibold text-foreground outline-none"
                >
                  {FX_CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                {fxCurrency !== "IDR" && (
                  <span className="tabular-nums">
                    1 {fxCurrency} = {formatIDR(fxRates[fxCurrency] ?? 1)}
                  </span>
                )}
              </div>
              <span className="tabular-nums">
                {fxCurrency === "IDR" && expr && expr !== String(parsedAmount) ? expr : ""}
              </span>
            </div>

            {fxCurrency === "IDR" ? (
              <p className="mt-1 text-3xl font-bold tracking-tight text-foreground tabular-nums">
                {formatIDR(parsedAmount)}
              </p>
            ) : (
              <div className="mt-2 space-y-1">
                <input
                  type="text"
                  inputMode="decimal"
                  value={foreignAmountRaw}
                  onChange={(e) => setForeignAmountRaw(e.target.value)}
                  placeholder={`Amount in ${fxCurrency}`}
                  className="w-full rounded-xl border border-border bg-surface px-3 py-1.5 text-center text-xl font-bold text-foreground tabular-nums outline-none focus:border-primary"
                />
                <p className="text-xs font-semibold text-primary tabular-nums">
                  = {formatIDR(parsedAmount)}
                </p>
              </div>
            )}
          </div>

          {/* Custom Thumb IDR Numpad (shown in IDR mode) */}
          {fxCurrency === "IDR" && (
            <div className="grid grid-cols-4 gap-1.5">
              <div className="col-span-3 grid grid-cols-3 gap-1.5">
                {NUMPAD_KEYS.map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleKeyPress(key)}
                    className="flex h-11 items-center justify-center rounded-2xl border border-border bg-surface-high text-base font-semibold text-foreground tabular-nums transition-transform duration-100 active:scale-95 cursor-pointer"
                  >
                    {key === "backspace" ? <Icon name="backspace" size={18} /> : key}
                  </button>
                ))}
              </div>
              <div className="flex flex-col gap-1.5">
                <button
                  type="button"
                  onClick={() => handleKeyPress("+")}
                  className="flex h-11 items-center justify-center rounded-2xl border border-border bg-surface-high text-base font-semibold text-primary active:scale-95 cursor-pointer"
                >
                  +
                </button>
                <button
                  type="button"
                  onClick={() => setExpr("")}
                  className="flex h-11 items-center justify-center rounded-2xl border border-border bg-surface-high text-xs font-semibold text-muted active:scale-95 cursor-pointer"
                >
                  CLR
                </button>
                <Button
                  variant="primary"
                  className="flex-1 rounded-2xl px-0"
                  disabled={!canSubmit || saving}
                  onClick={handleSave}
                >
                  <Icon name="check" size={22} />
                </Button>
              </div>
            </div>
          )}

          {/* Tab-Specific Selectors */}
          {tab === "expense" && (
            <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted">
                  {splitMode ? t(lang, "quickAdd.splitAcross") : t(lang, "quickAdd.bucket")}
                </span>
                {matchedRuleBucket && !splitMode && (
                  <span className="truncate rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-semibold text-primary">
                    Auto: {matchedRuleBucket}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {!editingTx && (
                  <button
                    type="button"
                    onClick={() => {
                      setPatunganMode((v) => {
                        const next = !v;
                        if (next) setSplitMode(false);
                        return next;
                      });
                    }}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold cursor-pointer",
                      patunganMode
                        ? "border-primary bg-primary/15 text-primary"
                        : "border-border bg-surface-high text-muted"
                    )}
                  >
                    <Icon name="group" size={14} />
                    <span>Patungan</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setSplitMode((v) => {
                      const next = !v;
                      if (next) setPatunganMode(false);
                      return next;
                    });
                  }}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold cursor-pointer",
                    splitMode
                      ? "border-primary bg-primary/15 text-primary"
                      : "border-border bg-surface-high text-muted"
                  )}
                >
                  <Icon name="call_split" size={14} />
                  <span>
                    {splitMode ? t(lang, "quickAdd.splitActive") : t(lang, "quickAdd.split")}
                  </span>
                </button>
              </div>
            </div>

            {patunganMode && !splitMode && (
              <div className="space-y-2.5 rounded-2xl border border-primary/25 bg-primary/8 p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-foreground">
                    Split Bill (Patungan)
                  </span>
                  <div className="flex items-center gap-1">
                    {[2, 3, 4, 5, 6].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setPatunganPeople(n)}
                        className={cn(
                          "size-6 rounded-full text-[11px] font-bold tabular-nums cursor-pointer",
                          patunganPeople === n
                            ? "bg-primary text-on-primary"
                            : "bg-surface-high text-muted"
                        )}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-border bg-surface px-3 py-2 tabular-nums">
                  <div>
                    <p className="text-[11px] text-muted">Your share (logged)</p>
                    <p className="text-sm font-bold text-primary">
                      {formatIDR(patunganSplit.myShare)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] text-muted">
                      Friends owe ({patunganSplit.people - 1}x)
                    </p>
                    <p className="text-sm font-semibold text-foreground">
                      {formatIDR(patunganSplit.othersShare)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={patunganFriends}
                    onChange={(e) => setPatunganFriends(e.target.value)}
                    placeholder="Friend / group name (e.g., Budi, Andi)"
                    className="min-w-0 flex-1 rounded-xl border border-border bg-surface px-3 py-1.5 text-xs text-foreground outline-none focus:border-primary"
                  />
                  <button
                    type="button"
                    onClick={() => setPatunganCreateIou((v) => !v)}
                    className={cn(
                      "shrink-0 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer",
                      patunganCreateIou
                        ? "border-primary bg-primary/15 text-primary"
                        : "border-border bg-surface text-muted"
                    )}
                  >
                    {patunganCreateIou ? "+ IOU On" : "IOU Off"}
                  </button>
                </div>
              </div>
            )}

            {!splitMode ? (
              <>
                <div className="grid grid-cols-3 gap-2">
                  {activeBuckets.map((b) => {
                    const token = BUCKET_COLOR_TOKENS[b.color];
                    const selected = bucketId === b.id;
                    const rem = bucketRemainingMap.get(b.id) ?? 0;
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => {
                          setManualBucketPicked(true);
                          setMatchedRuleBucket(null);
                          setBucketId(b.id);
                          setSubBucketId(undefined);
                        }}
                        className={cn(
                          "rounded-2xl border p-2.5 text-left transition-colors cursor-pointer",
                          selected
                            ? cn(token.border, token.bgSoft)
                            : "border-border bg-surface-high"
                        )}
                      >
                        <div className="flex items-center gap-1.5">
                          <Icon
                            name={b.icon}
                            size={16}
                            className={selected ? token.text : "text-muted"}
                          />
                          <span className="truncate text-xs font-semibold text-foreground">
                            {b.name}
                          </span>
                        </div>
                        <p className="mt-1 truncate text-[11px] text-muted tabular-nums">
                          {formatIDR(rem, { compact: true, masked })}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {availableSubBuckets.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {availableSubBuckets.map((sub) => (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() =>
                          setSubBucketId((prev) => (prev === sub.id ? undefined : sub.id))
                        }
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium cursor-pointer",
                          subBucketId === sub.id
                            ? "border-primary bg-primary/15 text-primary"
                            : "border-border bg-surface-high text-muted"
                        )}
                      >
                        <Icon name={sub.icon} size={14} />
                        <span>{sub.name}</span>
                      </button>
                    ))}
                  </div>
                )}

                {selectedBucketStat?.bucket.isSavingsBucket &&
                  savingsGoals.length > 0 &&
                  !editingTx && (
                    <div className="space-y-1.5 rounded-2xl border border-primary/25 bg-primary/8 p-2.5">
                      <span className="flex items-center gap-1.5 text-[11px] font-semibold text-primary">
                        <Icon name="flag" size={14} />
                        <span>{t(lang, "quickAdd.linkGoal")}</span>
                      </span>
                      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                        <button
                          type="button"
                          onClick={() => setLinkedGoalId("")}
                          className={cn(
                            "shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer",
                            !linkedGoalId
                              ? "border-primary bg-primary/15 text-primary"
                              : "border-border bg-surface text-muted"
                          )}
                        >
                          {t(lang, "quickAdd.noGoal")}
                        </button>
                        {savingsGoals.map((goal) => {
                          const pct =
                            goal.targetAmount > 0
                              ? Math.min(
                                  100,
                                  Math.round((goal.currentAmount / goal.targetAmount) * 100)
                                )
                              : 0;
                          return (
                            <button
                              key={goal.id}
                              type="button"
                              onClick={() => setLinkedGoalId(goal.id)}
                              className={cn(
                                "shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-medium tabular-nums cursor-pointer",
                                linkedGoalId === goal.id
                                  ? "border-primary bg-primary/15 text-primary"
                                  : "border-border bg-surface text-foreground"
                              )}
                            >
                              {goal.name} ({pct}%)
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                {selectedBucketStat?.dailyLimit && (
                  <div
                    className={cn(
                      "flex items-center justify-between rounded-2xl border px-3 py-2 text-xs tabular-nums",
                      projectedTodaySpend > selectedBucketStat.dailyLimit
                        ? "border-danger/35 bg-danger/10 text-danger"
                        : "border-border bg-surface-high text-muted"
                    )}
                  >
                    <span className="flex items-center gap-1.5 font-medium">
                      <Icon
                        name={
                          projectedTodaySpend > selectedBucketStat.dailyLimit
                            ? "warning"
                            : "verified_user"
                        }
                        size={15}
                      />
                      <span>
                        {projectedTodaySpend > selectedBucketStat.dailyLimit
                          ? "Exceeds daily limit"
                          : "Daily limit"}
                      </span>
                    </span>
                    <span className="font-semibold">
                      {formatIDR(projectedTodaySpend, { compact: true, masked })} /{" "}
                      {formatIDR(selectedBucketStat.dailyLimit, {
                        compact: true,
                        masked,
                      })}
                    </span>
                  </div>
                )}
              </>
            ) : (
              <div className="space-y-2 rounded-2xl border border-border bg-surface-high p-3">
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <span className="text-muted">Assigned</span>
                  <span
                    className={cn(
                      "font-semibold",
                      splitSum === parsedAmount ? "text-primary" : "text-warning"
                    )}
                  >
                    {formatIDR(splitSum)} / {formatIDR(parsedAmount)}
                  </span>
                </div>
                {activeBuckets.map((b) => (
                  <div key={b.id} className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-foreground">{b.name}</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const rest = Math.max(
                            0,
                            parsedAmount -
                              (splitSum - parseIDRInput(splitAmounts[b.id] ?? ""))
                          );
                          setSplitAmounts((prev) => ({
                            ...prev,
                            [b.id]: String(rest),
                          }));
                        }}
                        className="rounded-lg bg-surface px-2 py-1 text-[10px] font-medium text-primary cursor-pointer"
                      >
                        Rest
                      </button>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={splitAmounts[b.id] ?? ""}
                        onChange={(e) =>
                          setSplitAmounts((prev) => ({
                            ...prev,
                            [b.id]: e.target.value,
                          }))
                        }
                        placeholder="0"
                        className="w-24 rounded-xl border border-border bg-surface px-2.5 py-1 text-right text-xs font-semibold text-foreground tabular-nums outline-none"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
            </div>
          )}

          {tab === "income" && (
            <div className="space-y-3">
            <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-border bg-surface-high p-1">
              <button
                type="button"
                onClick={() => setIncomeMode("allowance")}
                className={cn(
                  "rounded-xl py-2 text-xs font-semibold transition-colors cursor-pointer",
                  incomeMode === "allowance"
                    ? "bg-surface text-foreground shadow-xs"
                    : "text-muted hover:text-foreground"
                )}
              >
                {t(lang, "quickAdd.allowanceTarget")}
              </button>
              <button
                type="button"
                onClick={() => setIncomeMode("bonus")}
                className={cn(
                  "rounded-xl py-2 text-xs font-semibold transition-colors cursor-pointer",
                  incomeMode === "bonus"
                    ? "bg-surface text-foreground shadow-xs"
                    : "text-muted hover:text-foreground"
                )}
              >
                {t(lang, "quickAdd.bonusExtra")}
              </button>
            </div>

            {incomeMode === "allowance" ? (
              <div className="rounded-2xl border border-primary/25 bg-primary/10 px-3.5 py-2.5 text-xs text-muted">
                <p className="font-semibold text-primary">
                  Credits account toward Monthly Target
                </p>
                <p className="mt-0.5">
                  Adds this deposit to your chosen bank/wallet (e.g. BRI or BSI) and tracks progress toward {formatIDR(summary.grossAllowance, { compact: true })} without inflating bucket limits.
                </p>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between rounded-2xl border border-border bg-surface-high px-3.5 py-2.5">
                  <div>
                    <p className="text-sm font-medium text-foreground">
                      Auto-split by active %
                    </p>
                    <p className="text-xs text-muted">
                      Distribute extra income across your buckets
                    </p>
                  </div>
                  <Switch.Root
                    checked={autoSplitIncome}
                    onCheckedChange={setAutoSplitIncome}
                    className="relative h-7 w-12 shrink-0 rounded-full border border-border bg-surface-highest data-[state=checked]:border-primary data-[state=checked]:bg-primary cursor-pointer"
                  >
                    <Switch.Thumb className="block size-5 translate-x-1 rounded-full bg-foreground transition-transform duration-150 data-[state=checked]:translate-x-6 data-[state=checked]:bg-on-primary" />
                  </Switch.Root>
                </div>

                {autoSplitIncome ? (
                  <div className="space-y-1.5 rounded-2xl border border-border bg-surface-high p-3 text-xs">
                    {incomePreview.map(({ bucket, amount }) => (
                      <div key={bucket.id} className="flex items-center justify-between tabular-nums">
                        <span className="text-muted">
                          {bucket.name} ({bucket.percentage}%)
                        </span>
                        <span className="font-semibold text-primary">
                          +{formatIDR(amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-2">
                    {activeBuckets.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => setBucketId(b.id)}
                        className={cn(
                          "rounded-2xl border px-3 py-2 text-xs font-semibold cursor-pointer",
                          bucketId === b.id
                            ? "border-primary bg-primary/15 text-primary"
                            : "border-border bg-surface-high text-foreground"
                        )}
                      >
                        {b.name}
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
            </div>
          )}

          {tab === "transfer" && (
            <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setTransferKind("bucket")}
                className={cn(
                  "rounded-2xl border py-2 text-xs font-semibold cursor-pointer",
                  transferKind === "bucket"
                    ? "border-primary bg-primary/15 text-primary"
                    : "border-border bg-surface-high text-muted"
                )}
              >
                {t(lang, "quickAdd.bucketToBucket")}
              </button>
              <button
                type="button"
                onClick={() => setTransferKind("wallet")}
                className={cn(
                  "rounded-2xl border py-2 text-xs font-semibold cursor-pointer",
                  transferKind === "wallet"
                    ? "border-primary bg-primary/15 text-primary"
                    : "border-border bg-surface-high text-muted"
                )}
              >
                {t(lang, "quickAdd.walletToWallet")}
              </button>
            </div>

            {transferKind === "bucket" ? (
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold uppercase text-muted">
                      From Bucket
                    </label>
                    <select
                      value={bucketId}
                      onChange={(e) => {
                        const nextFrom = e.target.value;
                        setBucketId(nextFrom);
                        if (nextFrom === toBucketId) {
                          const alt = activeBuckets.find((b) => b.id !== nextFrom);
                          if (alt) setToBucketId(alt.id);
                        }
                      }}
                      className="w-full rounded-2xl border border-border bg-surface-high px-3 py-2 text-xs font-medium text-foreground outline-none"
                    >
                      {activeBuckets.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold uppercase text-muted">
                      To Bucket
                    </label>
                    <select
                      value={toBucketId}
                      onChange={(e) => {
                        const nextTo = e.target.value;
                        setToBucketId(nextTo);
                        if (nextTo === bucketId) {
                          const alt = activeBuckets.find((b) => b.id !== nextTo);
                          if (alt) setBucketId(alt.id);
                        }
                      }}
                      className="w-full rounded-2xl border border-border bg-surface-high px-3 py-2 text-xs font-medium text-foreground outline-none"
                    >
                      {activeBuckets.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {bucketId && toBucketId && bucketId !== toBucketId && (
                  <div className="space-y-1 rounded-2xl border border-border bg-surface-high p-3 text-xs tabular-nums">
                    <div className="flex items-center justify-between">
                      <span className="text-muted">
                        {activeBuckets.find((b) => b.id === bucketId)?.name}
                      </span>
                      <span className="font-medium text-foreground">
                        {formatIDR(bucketRemainingMap.get(bucketId) ?? 0, {
                          compact: true,
                          masked,
                        })}{" "}
                        -&gt;{" "}
                        <span className="text-warning">
                          {formatIDR(
                            (bucketRemainingMap.get(bucketId) ?? 0) - parsedAmount,
                            { compact: true, masked }
                          )}
                        </span>
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-muted">
                        {activeBuckets.find((b) => b.id === toBucketId)?.name}
                      </span>
                      <span className="font-medium text-foreground">
                        {formatIDR(bucketRemainingMap.get(toBucketId) ?? 0, {
                          compact: true,
                          masked,
                        })}{" "}
                        -&gt;{" "}
                        <span className="text-primary">
                          {formatIDR(
                            (bucketRemainingMap.get(toBucketId) ?? 0) + parsedAmount,
                            { compact: true, masked }
                          )}
                        </span>
                      </span>
                    </div>
                    <p className="pt-0.5 text-[11px] text-muted">
                      Moves budget limit between envelopes (not counted as spending).
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold uppercase text-muted">
                    From Wallet
                  </label>
                  <select
                    value={walletId}
                    onChange={(e) => setWalletId(e.target.value)}
                    className="w-full rounded-2xl border border-border bg-surface-high px-3 py-2 text-xs font-medium text-foreground outline-none"
                  >
                    {wallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold uppercase text-muted">
                    To Wallet
                  </label>
                  <select
                    value={toWalletId}
                    onChange={(e) => setToWalletId(e.target.value)}
                    className="w-full rounded-2xl border border-border bg-surface-high px-3 py-2 text-xs font-medium text-foreground outline-none"
                  >
                    {wallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                        {w.isSavingsWallet ? " (Savings)" : ""}
                      </option>
                    ))}
                  </select>
                </div>

                {isDirectSavingsTransfer && (
                  <div className="col-span-2 space-y-2 rounded-2xl border border-primary/30 bg-primary/10 p-3 text-xs">
                    <div className="flex items-start gap-2">
                      <Icon name="savings" size={16} className="mt-0.5 shrink-0 text-primary" />
                      <div className="min-w-0">
                        <p className="font-semibold text-primary">
                          {defaultSavingsBucket
                            ? `${defaultSavingsBucket.name} · ${toWalletObj?.name}`
                            : toWalletObj?.name}
                        </p>
                        <p className="text-[11px] text-muted">
                          {t(lang, "quickAdd.directSavingsBanner")}
                        </p>
                      </div>
                    </div>

                    {savingsGoals.length > 0 && !editingTx && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => setLinkedGoalId("")}
                          className={cn(
                            "rounded-full border px-2.5 py-0.5 text-[11px] font-medium cursor-pointer",
                            !linkedGoalId
                              ? "border-primary bg-primary/15 text-primary"
                              : "border-border bg-surface text-muted"
                          )}
                        >
                          {t(lang, "quickAdd.noGoal")}
                        </button>
                        {savingsGoals.map((g) => (
                          <button
                            key={g.id}
                            type="button"
                            onClick={() => setLinkedGoalId(g.id)}
                            className={cn(
                              "rounded-full border px-2.5 py-0.5 text-[11px] font-medium cursor-pointer",
                              linkedGoalId === g.id
                                ? "border-primary bg-primary/15 text-primary"
                                : "border-border bg-surface text-foreground"
                            )}
                          >
                            {g.name}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
            </div>
          )}

          {/* Optional Biaya Admin & Parkir Toggles */}
          {(tab === "expense" || (tab === "transfer" && transferKind === "wallet")) && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    void triggerHaptic("light");
                    setShowAdminFee((v) => !v);
                  }}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer",
                    showAdminFee
                      ? "border-warning/50 bg-warning/15 text-warning"
                      : "border-border bg-surface-high text-muted hover:text-foreground"
                  )}
                >
                  <Icon name={showAdminFee ? "check_circle" : "add"} size={13} />
                  <span>{t(lang, "quickAdd.adminFee")}</span>
                </button>

                {tab === "expense" && (
                  <button
                    type="button"
                    onClick={() => {
                      void triggerHaptic("light");
                      setShowParkingFee((v) => !v);
                    }}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer",
                      showParkingFee
                        ? "border-info/50 bg-info/15 text-info"
                        : "border-border bg-surface-high text-muted hover:text-foreground"
                    )}
                  >
                    <Icon name={showParkingFee ? "check_circle" : "add"} size={13} />
                    <span>{t(lang, "quickAdd.parkingFee")}</span>
                  </button>
                )}

                {(parsedAdminFee > 0 || (tab === "expense" && parsedParkingFee > 0)) &&
                  parsedAmount > 0 && (
                    <span className="ml-auto text-[11px] font-semibold text-muted tabular-nums">
                      {t(lang, "quickAdd.totalDebited")}{" "}
                      <span className="text-foreground">
                        {formatIDR(
                          parsedAmount +
                            parsedAdminFee +
                            (tab === "expense" ? parsedParkingFee : 0),
                          { compact: true, masked }
                        )}
                      </span>
                    </span>
                  )}
              </div>

              {showAdminFee && (
                <div className="flex items-center gap-2 rounded-2xl border border-warning/30 bg-warning/8 px-3 py-2">
                  <Icon name="receipt" size={15} className="shrink-0 text-warning" />
                  <span className="shrink-0 text-[11px] font-semibold text-foreground">
                    {t(lang, "quickAdd.adminFee")}
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={adminFeeRaw}
                    onChange={(e) => setAdminFeeRaw(e.target.value)}
                    placeholder="2500"
                    className="min-w-0 flex-1 rounded-xl border border-border bg-surface px-2.5 py-1 text-right text-xs font-semibold text-foreground tabular-nums outline-none focus:border-warning"
                  />
                  <div className="flex shrink-0 items-center gap-1">
                    {[
                      { label: "1rb", val: "1000" },
                      { label: "2.5rb", val: "2500" },
                      { label: "6.5rb", val: "6500" },
                    ].map((preset) => (
                      <button
                        key={preset.val}
                        type="button"
                        onClick={() => setAdminFeeRaw(preset.val)}
                        className="rounded-lg border border-border bg-surface px-1.5 py-0.5 text-[10px] font-medium text-muted hover:text-foreground cursor-pointer"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {showParkingFee && tab === "expense" && (
                <div className="flex items-center gap-2 rounded-2xl border border-info/30 bg-info/8 px-3 py-2">
                  <Icon name="local_parking" size={15} className="shrink-0 text-info" />
                  <span className="shrink-0 text-[11px] font-semibold text-foreground">
                    {t(lang, "quickAdd.parkingFee")}
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={parkingFeeRaw}
                    onChange={(e) => setParkingFeeRaw(e.target.value)}
                    placeholder="2000"
                    className="min-w-0 flex-1 rounded-xl border border-border bg-surface px-2.5 py-1 text-right text-xs font-semibold text-foreground tabular-nums outline-none focus:border-info"
                  />
                  <div className="flex shrink-0 items-center gap-1">
                    {[
                      { label: "2rb", val: "2000" },
                      { label: "3rb", val: "3000" },
                      { label: "5rb", val: "5000" },
                    ].map((preset) => (
                      <button
                        key={preset.val}
                        type="button"
                        onClick={() => setParkingFeeRaw(preset.val)}
                        className="rounded-lg border border-border bg-surface px-1.5 py-0.5 text-[10px] font-medium text-muted hover:text-foreground cursor-pointer"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Wallet Pills + Note + Date */}
          {!(tab === "transfer" && transferKind === "wallet") && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {wallets.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => setWalletId(w.id)}
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium cursor-pointer",
                    walletId === w.id
                      ? "border-primary bg-primary/15 text-primary"
                      : "border-border bg-surface-high text-muted"
                  )}
                >
                  <Icon name={w.icon} size={14} />
                  <span>{w.name}</span>
                </button>
              ))}
            </div>
          )}

          {tab === "expense" && !splitMode && learnableKeyword && (
            <div className="flex items-center justify-between px-1 text-[11px]">
              <span className="truncate text-muted">
                Rule: &ldquo;{learnableKeyword}&rdquo;
              </span>
              <button
                type="button"
                onClick={() => setRememberRule((v) => !v)}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-semibold cursor-pointer",
                  rememberRule
                    ? "border-primary/40 bg-primary/12 text-primary"
                    : "border-border bg-surface-high text-muted"
                )}
              >
                <Icon name="psychology" size={13} />
                <span>{rememberRule ? "Remember rule" : "One-off"}</span>
              </button>
            </div>
          )}

          {/* Hashtag Magnifier Carousel */}
          <div className="flex items-center gap-2">
            <MagnifierCarousel
              items={Array.from(new Set([...PRESET_TAGS, ...tags]))}
              getKey={(tag) => tag}
              itemWidthClass="w-auto"
              alignClass="items-center"
              trailingSpacerClass="w-[24%] shrink-0"
              className="min-w-0 flex-1"
              renderItem={(tag) => {
                const active = tags.includes(tag);
                return (
                  <button
                    type="button"
                    onClick={() =>
                      setTags((prev) =>
                        prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag]
                      )
                    }
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer",
                      active
                        ? "border-primary bg-primary/15 text-primary"
                        : "border-border bg-surface-high text-muted"
                    )}
                  >
                    #{tag}
                  </button>
                );
              }}
            />
            <input
              type="text"
              value={tagDraft}
              onChange={(e) => setTagDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === ",") {
                  e.preventDefault();
                  const clean = tagDraft.replace(/^#/, "").trim().toLowerCase();
                  if (clean && !tags.includes(clean)) {
                    setTags((prev) => [...prev, clean]);
                  }
                  setTagDraft("");
                }
              }}
              placeholder="+ #tag"
              className="w-20 shrink-0 rounded-full border border-border bg-surface-high px-2.5 py-1 text-[11px] text-foreground outline-none focus:border-primary"
            />
          </div>

          <Button
            variant="primary"
            size="lg"
            className="w-full"
            disabled={!canSubmit || saving}
            onClick={handleSave}
          >
            <span>
              {saving
                ? t(lang, "quickAdd.saving")
                : editingTx
                  ? t(lang, "quickAdd.updateEntry")
                  : t(lang, "quickAdd.saveEntry")}
            </span>
          </Button>
        </div>
      </Sheet>

      {/* Receipt Zoom Sheet */}
      <Sheet
        open={zoomReceiptOpen && Boolean(receiptImage)}
        onOpenChange={setZoomReceiptOpen}
        title="Attached Receipt"
      >
        {receiptImage && (
          <img
            src={receiptImage}
            alt="Receipt preview"
            className="w-full rounded-2xl border border-border object-contain"
          />
        )}
      </Sheet>

      {/* Quick Suggestions Manager Sheet */}
      <Sheet
        open={tplSheetOpen}
        onOpenChange={setTplSheetOpen}
        title="Quick Suggestions"
        description="Manage or remove 1-tap presets shown in Quick Log"
      >
        <div className="space-y-4">
          <div className="max-h-48 space-y-2 overflow-y-auto pr-1">
            {templates.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-border py-4 text-center text-xs text-muted">
                No quick suggestions yet. Add your own below.
              </p>
            ) : (
              templates.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between rounded-2xl border border-border bg-surface-high px-3.5 py-2.5"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Icon name={t.icon} size={18} className="shrink-0 text-primary" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">
                        {t.name}
                      </p>
                      <p className="text-xs text-muted tabular-nums">
                        {formatIDR(t.amount)}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label={`Delete ${t.name}`}
                    onClick={() => setPendingDeleteTpl(t)}
                    className="text-muted hover:text-danger cursor-pointer"
                  >
                    <Icon name="delete" size={18} />
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="space-y-2.5 border-t border-border pt-3">
            <p className="text-xs font-semibold uppercase text-muted">
              Add Quick Suggestion
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Choose suggestion icon"
                onClick={() => setShowTplIcons((v) => !v)}
                className="flex size-10 shrink-0 items-center justify-center rounded-2xl border border-border bg-surface-high text-primary hover:border-primary cursor-pointer"
              >
                <Icon name={tplIcon} size={20} />
              </button>
              <input
                type="text"
                value={tplName}
                onChange={(e) => setTplName(e.target.value)}
                placeholder="Name (e.g., GrabFood, Matcha)"
                className="min-w-0 flex-1 rounded-2xl border border-border bg-surface-high px-3.5 py-2 text-sm outline-none focus:border-primary"
              />
            </div>

            {showTplIcons && (
              <IconPicker
                value={tplIcon}
                onChange={(ic) => {
                  setTplIcon(ic);
                  setShowTplIcons(false);
                }}
                defaultCategory={inferIconCategoryFromName(tplName)}
                maxHeightClass="max-h-40"
              />
            )}

            <input
              type="text"
              inputMode="numeric"
              value={tplAmountRaw}
              onChange={(e) => setTplAmountRaw(e.target.value)}
              placeholder="Amount (e.g., 25000)"
              className="w-full rounded-2xl border border-border bg-surface-high px-3.5 py-2 text-sm tabular-nums outline-none focus:border-primary"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={tplBucketId}
                onChange={(e) => setTplBucketId(e.target.value)}
                className="rounded-2xl border border-border bg-surface-high px-3 py-2 text-xs outline-none"
              >
                {activeBuckets.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
              <select
                value={tplWalletId}
                onChange={(e) => setTplWalletId(e.target.value)}
                className="rounded-2xl border border-border bg-surface-high px-3 py-2 text-xs outline-none"
              >
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>
            <Button
              variant="primary"
              className="w-full"
              disabled={!tplName.trim() || parseIDRInput(tplAmountRaw) <= 0}
              onClick={async () => {
                const amt = parseIDRInput(tplAmountRaw);
                if (!tplName.trim() || amt <= 0) return;
                await upsertTemplate({
                  name: tplName.trim(),
                  amount: amt,
                  bucketId: tplBucketId || activeBuckets[0]?.id || "b_needs",
                  walletId: tplWalletId || wallets[0]?.id || "w_bank",
                  icon: tplIcon,
                  sortOrder: templates.length,
                });
                void triggerHaptic("success");
                setTplName("");
                setTplAmountRaw("");
                onSaved("Quick suggestion added");
              }}
            >
              <span>Save Suggestion</span>
            </Button>
          </div>
        </div>
      </Sheet>

      <ConfirmDialog
        open={deleteTxConfirmOpen}
        onOpenChange={setDeleteTxConfirmOpen}
        title="Delete Transaction?"
        description="This entry will be removed permanently and wallet/bucket balances will recalculate."
        confirmLabel="Delete"
        tone="danger"
        onConfirm={handleDelete}
      />

      <ConfirmDialog
        open={Boolean(pendingDeleteTpl)}
        onOpenChange={(o) => {
          if (!o) setPendingDeleteTpl(null);
        }}
        title="Remove Quick Suggestion?"
        description={`Remove "${pendingDeleteTpl?.name ?? ""}" from your 1-tap suggestions strip?`}
        confirmLabel="Remove"
        tone="danger"
        onConfirm={async () => {
          if (!pendingDeleteTpl) return;
          const name = pendingDeleteTpl.name;
          await deleteTemplate(pendingDeleteTpl.id);
          setPendingDeleteTpl(null);
          onSaved(`Removed "${name}"`);
        }}
      />
    </>
  );
}
