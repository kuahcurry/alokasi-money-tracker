import { useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import * as Switch from "@radix-ui/react-switch";
import * as Tabs from "@radix-ui/react-tabs";
import { FxTrendChart } from "@/components/charts/FxTrendChart";
import { AlokasiLogo } from "@/components/ui/AlokasiLogo";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Icon } from "@/components/ui/Icon";
import { NumericInput } from "@/components/ui/NumericInput";
import { PageHelpButton } from "@/components/ui/PageHelpButton";
import { Sheet } from "@/components/ui/Sheet";
import {
  deleteMerchantRule,
  deleteTemplate,
  deleteWallet,
  depositAllowanceToWallet,
  exportFullBackupJSON,
  exportTransactionsCSV,
  importFullBackupJSON,
  resetAllData,
  updateSettings,
  upsertMerchantRule,
  upsertTemplate,
  upsertWallet,
} from "@/db/actions";
import { DEFAULT_FX_RATES } from "@/db/seed";
import type {
  AppSettings,
  Bucket,
  CycleType,
  MerchantRule,
  QuickTemplate,
  ThemeMode,
  Wallet,
  WalletCategory,
} from "@/db/types";
import type { WalletStat } from "@/lib/allocator";
import { formatIDR, parseIDRInput } from "@/lib/currency";
import {
  desktopQuitApp,
  downloadAndInstallDesktopUpdate,
  isDesktopUI,
  isTauriDesktop,
} from "@/lib/desktop";
import { fetchLiveFxRates } from "@/lib/fx";
import {
  findAlokasiGist,
  pullBackupFromGist,
  pushBackupToGist,
  verifyGitHubToken,
} from "@/lib/gistSync";
import { triggerHaptic } from "@/lib/haptics";
import { t, type AppLanguage } from "@/lib/i18n";
import {
  sendTestNotification,
  syncDailyReminder,
  syncWeeklyReportReminder,
} from "@/lib/notifications";
import {
  generateSalt,
  getBiometricStatus,
  hashPin,
  registerBiometricCredential,
  type BiometricStatus,
} from "@/lib/security";
import {
  pullSnapshotFromSupabase,
  pushSnapshotToSupabase,
  refreshSupabaseSession,
  signInSupabase,
  signUpSupabase,
  SUPABASE_SCHEMA_SQL,
} from "@/lib/supabaseSync";
import {
  checkForApkUpdate,
  downloadAndInstallApk,
  getInstalledAppVersion,
  getNativeBuildInfo,
  isAllowedUpdateUrl,
  shareBackupToGoogleDrive,
  type ApkDownloadProgress,
  type ApkUpdateInfo,
  type NativeBuildInfo,
} from "@/lib/updater";
import { WALLET_ICONS } from "@/lib/tokens";
import { cn } from "@/lib/utils";
import { APP_VERSION, DEFAULT_UPDATE_REPO } from "@/lib/version";
import {
  inferWalletCategory,
  WALLET_CATEGORY_META,
  WALLET_CATEGORY_ORDER,
} from "@/lib/walletGroups";

interface SettingsViewProps {
  settings: AppSettings;
  activeBuckets: Bucket[];
  wallets: Wallet[];
  walletStats?: WalletStat[];
  templates: QuickTemplate[];
  merchantRules: MerchantRule[];
  initialUpdateInfo?: ApkUpdateInfo | null;
  initialOpenSheet?: "wallets" | null;
  onConsumeInitialSheet?: () => void;
  onOpenBuckets?: () => void;
  onOpenWhatsNew?: () => void;
  onBack?: () => void;
  onNotify: (msg: string) => void;
}

function formatMegabytes(bytes: number): string {
  if (bytes <= 0) return "0 MB";
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function triggerFileDownload(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function SettingsView({
  settings,
  activeBuckets,
  wallets,
  walletStats,
  templates,
  merchantRules,
  initialUpdateInfo,
  initialOpenSheet,
  onConsumeInitialSheet,
  onOpenBuckets,
  onOpenWhatsNew,
  onBack,
  onNotify,
}: SettingsViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isDesktop = isDesktopUI();
  const inTauri = isTauriDesktop();

  const [allowanceSheetOpen, setAllowanceSheetOpen] = useState(false);
  const [allowanceDraft, setAllowanceDraft] = useState(String(settings.monthlyAllowance));
  const [cycleTypeDraft, setCycleTypeDraft] = useState<CycleType>(settings.cycleType);
  const [paydayDraft, setPaydayDraft] = useState(settings.paydayDay);
  const [allowanceWalletDraft, setAllowanceWalletDraft] = useState(
    settings.defaultAllowanceWalletId ?? wallets[0]?.id ?? "w_bank"
  );

  const [remindersSheetOpen, setRemindersSheetOpen] = useState(false);
  const [dailyReminderDraft, setDailyReminderDraft] = useState(
    Boolean(settings.dailyReminderEnabled)
  );
  const [dailyTimeDraft, setDailyTimeDraft] = useState(
    settings.dailyReminderTime ?? "20:30"
  );
  const [billReminderDraft, setBillReminderDraft] = useState(
    settings.billReminderEnabled ?? true
  );
  const [reportEmailDraft, setReportEmailDraft] = useState(
    settings.reportEmail ?? ""
  );
  const [weeklyReportReminderDraft, setWeeklyReportReminderDraft] = useState(
    Boolean(settings.weeklyReportReminder)
  );
  const [reminderBusy, setReminderBusy] = useState(false);

  const [walletsSheetOpen, setWalletsSheetOpen] = useState(false);
  const [editingWalletId, setEditingWalletId] = useState<string | null>(null);
  const [walletName, setWalletName] = useState("");
  const [walletInitialRaw, setWalletInitialRaw] = useState("0");
  const [walletIcon, setWalletIcon] = useState(WALLET_ICONS[0]);
  const [walletCategory, setWalletCategory] = useState<WalletCategory>("bank");
  const [walletAccountNumber, setWalletAccountNumber] = useState("");
  const [walletIsSavings, setWalletIsSavings] = useState(false);

  const walletBalanceMap = new Map(
    (walletStats ?? []).map((ws) => [ws.wallet.id, ws.balance])
  );

  const [tplSheetOpen, setTplSheetOpen] = useState(false);
  const [tplName, setTplName] = useState("");
  const [tplAmountRaw, setTplAmountRaw] = useState("");
  const [tplBucketId, setTplBucketId] = useState(activeBuckets[0]?.id ?? "");
  const [tplWalletId, setTplWalletId] = useState(wallets[0]?.id ?? "");

  const [rulesSheetOpen, setRulesSheetOpen] = useState(false);
  const [ruleKeywordDraft, setRuleKeywordDraft] = useState("");
  const [ruleBucketDraft, setRuleBucketDraft] = useState(activeBuckets[0]?.id ?? "");
  const [ruleWalletDraft, setRuleWalletDraft] = useState(wallets[0]?.id ?? "");

  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  // Phase 3: Security, OCR, FX
  const [securitySheetOpen, setSecuritySheetOpen] = useState(false);
  const [pinDraft, setPinDraft] = useState("");
  const [pinConfirm, setPinConfirm] = useState("");
  const [biometricStatus, setBiometricStatus] = useState<BiometricStatus>({
    available: false,
  });

  const [ocrSheetOpen, setOcrSheetOpen] = useState(false);
  const [ocrEngineDraft, setOcrEngineDraft] = useState<"offline" | "gemini">(
    settings.ocrEngine ?? "offline"
  );
  const [geminiKeyDraft, setGeminiKeyDraft] = useState(settings.geminiApiKey ?? "");

  const [fxSheetOpen, setFxSheetOpen] = useState(false);
  const [fxDraft, setFxDraft] = useState<Record<string, string>>({});
  const [fxFetching, setFxFetching] = useState(false);

  // Phase 4: Cloud Sync (GitHub Gist + Supabase)
  const [syncSheetOpen, setSyncSheetOpen] = useState(false);
  const [syncProviderTab, setSyncProviderTab] = useState<"gist" | "supabase">("gist");
  const [gistTokenDraft, setGistTokenDraft] = useState(settings.githubGistToken ?? "");
  const [gistIdDraft, setGistIdDraft] = useState(settings.githubGistId ?? "");
  const [showAdvancedGist, setShowAdvancedGist] = useState(false);
  const [sbUrlDraft, setSbUrlDraft] = useState(
    settings.supabaseUrl ?? import.meta.env.VITE_SUPABASE_URL ?? ""
  );
  const [sbKeyDraft, setSbKeyDraft] = useState(
    settings.supabaseAnonKey ?? import.meta.env.VITE_SUPABASE_ANON_KEY ?? ""
  );
  const [sbEmailDraft, setSbEmailDraft] = useState(settings.supabaseEmail ?? "");
  const [sbPasswordDraft, setSbPasswordDraft] = useState("");
  const [syncBusy, setSyncBusy] = useState(false);

  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [widgetGuideOpen, setWidgetGuideOpen] = useState(false);
  const [installedVersion, setInstalledVersion] = useState(APP_VERSION);
  const [updateInfo, setUpdateInfo] = useState<ApkUpdateInfo | null>(
    initialUpdateInfo ?? null
  );
  const [nativeBuildInfo, setNativeBuildInfo] = useState<NativeBuildInfo | null>(null);
  const [downloadingUpdate, setDownloadingUpdate] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<ApkDownloadProgress | null>(
    null
  );
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    run: () => void | Promise<void>;
  } | null>(null);

  useEffect(() => {
    if (initialUpdateInfo) {
      setUpdateInfo(initialUpdateInfo);
    }
  }, [initialUpdateInfo]);

  useEffect(() => {
    if (initialOpenSheet === "wallets") {
      setWalletsSheetOpen(true);
      onConsumeInitialSheet?.();
    }
  }, [initialOpenSheet, onConsumeInitialSheet]);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    getNativeBuildInfo()
      .then((info) => {
        setNativeBuildInfo(info);
        if (info?.versionName?.trim()) {
          setInstalledVersion(info.versionName.trim());
        }
      })
      .catch(() => {});
  }, []);

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    try {
      const currentVer = await getInstalledAppVersion();
      setInstalledVersion(currentVer);
      const info = await checkForApkUpdate(DEFAULT_UPDATE_REPO, currentVer);
      setUpdateInfo(info);
      onNotify(
        info.hasUpdate
          ? `New version v${info.latestVersion} available`
          : `Alokasi v${currentVer} is up to date`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not check updates");
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleInstallUpdate = async () => {
    if (!updateInfo?.apkUrl || downloadingUpdate) return;
    setDownloadingUpdate(true);
    setDownloadProgress({ progress: 0, downloadedBytes: 0, totalBytes: 0 });
    try {
      const status = await downloadAndInstallApk(updateInfo.apkUrl, (p) => {
        setDownloadProgress(p);
      });
      if (status === "installer_opened") {
        onNotify("Update downloaded — confirm Install on screen");
      } else if (status === "permission_required") {
        onNotify("Allow Install Unknown Apps for Alokasi, then tap Update again");
      } else {
        onNotify("Opening APK download in browser");
      }
      if (Capacitor.isNativePlatform()) {
        getNativeBuildInfo()
          .then((info) => setNativeBuildInfo(info))
          .catch(() => {});
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed to download APK");
    } finally {
      setDownloadingUpdate(false);
    }
  };

  const openSyncSheet = () => {
    setSyncProviderTab(
      settings.supabaseAccessToken && !settings.githubGistToken ? "supabase" : "gist"
    );
    setGistTokenDraft(settings.githubGistToken ?? "");
    setGistIdDraft(settings.githubGistId ?? "");
    setShowAdvancedGist(false);
    setSbUrlDraft(settings.supabaseUrl ?? import.meta.env.VITE_SUPABASE_URL ?? "");
    setSbKeyDraft(settings.supabaseAnonKey ?? import.meta.env.VITE_SUPABASE_ANON_KEY ?? "");
    setSbEmailDraft(settings.supabaseEmail ?? "");
    setSbPasswordDraft("");
    setSyncSheetOpen(true);
  };

  const handleConnectGist = async () => {
    const token = gistTokenDraft.trim();
    if (!token) {
      onNotify("Paste your GitHub Personal Access Token (gist scope)");
      return;
    }
    setSyncBusy(true);
    try {
      const { username } = await verifyGitHubToken(token);
      let resolvedGistId = gistIdDraft.trim() || undefined;
      if (!resolvedGistId) {
        const existing = await findAlokasiGist(token);
        resolvedGistId = existing?.gistId;
      }

      if (resolvedGistId) {
        const pulled = await pullBackupFromGist({ token, gistId: resolvedGistId });
        const preservedCreds = {
          githubGistToken: token,
          githubGistId: resolvedGistId,
          githubUsername: username,
          autoSyncGist: true,
          lastGistSyncedAt: Math.max(Date.now(), pulled.updatedAtMs),
          geminiApiKey: settings.geminiApiKey,
          supabaseUrl: settings.supabaseUrl,
          supabaseAnonKey: settings.supabaseAnonKey,
          supabaseEmail: settings.supabaseEmail,
          supabaseUserId: settings.supabaseUserId,
          supabaseAccessToken: settings.supabaseAccessToken,
          supabaseRefreshToken: settings.supabaseRefreshToken,
          lastSyncedAt: settings.lastSyncedAt,
          desktopCustomTitlebar: settings.desktopCustomTitlebar,
          desktopMinimizeToTray: settings.desktopMinimizeToTray,
          desktopAlwaysOnTop: settings.desktopAlwaysOnTop,
          desktopStartSidebarCollapsed: settings.desktopStartSidebarCollapsed,
        };
        await importFullBackupJSON(pulled.payloadJson);
        await updateSettings(preservedCreds);
        onNotify(`Connected @${username} & synced your mobile data!`);
      } else {
        await updateSettings({
          githubGistToken: token,
          githubUsername: username,
          autoSyncGist: true,
        });
        onNotify(`Connected @${username} — tap Push to create secret Gist`);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed to verify GitHub token");
    } finally {
      setSyncBusy(false);
    }
  };

  const handlePushGist = async () => {
    const token = settings.githubGistToken?.trim();
    if (!token) return;
    setSyncBusy(true);
    try {
      const json = await exportFullBackupJSON();
      const res = await pushBackupToGist(
        { token, gistId: settings.githubGistId },
        json
      );
      await updateSettings({
        githubGistId: res.gistId,
        lastGistSyncedAt: Date.now(),
      });
      onNotify("Pushed backup to secret GitHub Gist");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "GitHub Gist push failed");
    } finally {
      setSyncBusy(false);
    }
  };

  const handlePullGist = async () => {
    const token = settings.githubGistToken?.trim();
    const gistId = settings.githubGistId?.trim();
    if (!token || !gistId) return;
    setSyncBusy(true);
    try {
      const pulled = await pullBackupFromGist({ token, gistId });
      const preservedCreds = {
        githubGistToken: token,
        githubGistId: gistId,
        githubUsername: settings.githubUsername,
        autoSyncGist: settings.autoSyncGist ?? true,
        lastGistSyncedAt: Math.max(Date.now(), pulled.updatedAtMs),
        geminiApiKey: settings.geminiApiKey,
        supabaseUrl: settings.supabaseUrl,
        supabaseAnonKey: settings.supabaseAnonKey,
        supabaseEmail: settings.supabaseEmail,
        supabaseUserId: settings.supabaseUserId,
        supabaseAccessToken: settings.supabaseAccessToken,
        supabaseRefreshToken: settings.supabaseRefreshToken,
        lastSyncedAt: settings.lastSyncedAt,
        desktopCustomTitlebar: settings.desktopCustomTitlebar,
        desktopMinimizeToTray: settings.desktopMinimizeToTray,
        desktopAlwaysOnTop: settings.desktopAlwaysOnTop,
        desktopStartSidebarCollapsed: settings.desktopStartSidebarCollapsed,
      };
      await importFullBackupJSON(pulled.payloadJson);
      await updateSettings(preservedCreds);
      onNotify("Restored backup from GitHub Gist");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "GitHub Gist pull failed");
    } finally {
      setSyncBusy(false);
    }
  };

  const handleDisconnectGist = async () => {
    await updateSettings({
      githubGistToken: undefined,
      githubGistId: undefined,
      githubUsername: undefined,
    });
    setGistTokenDraft("");
    setGistIdDraft("");
    onNotify("Disconnected GitHub Gist sync");
  };

  const withValidToken = async () => {
    const url = (settings.supabaseUrl ?? sbUrlDraft).trim();
    const anonKey = (settings.supabaseAnonKey ?? sbKeyDraft).trim();
    const userId = settings.supabaseUserId ?? "";
    const accessToken = settings.supabaseAccessToken ?? "";
    if (!url || !anonKey || !userId || !accessToken) {
      throw new Error("Please sign in to Supabase first");
    }
    return { url, anonKey, userId, accessToken };
  };

  const handleSupabaseAuth = async (mode: "signin" | "signup") => {
    if (!sbUrlDraft.trim() || !sbKeyDraft.trim() || !sbEmailDraft.trim() || !sbPasswordDraft) {
      onNotify("Enter URL, anon key, email, and password");
      return;
    }
    setSyncBusy(true);
    try {
      if (mode === "signin") {
        const session = await signInSupabase(
          sbUrlDraft,
          sbKeyDraft,
          sbEmailDraft,
          sbPasswordDraft
        );
        await updateSettings({
          supabaseUrl: sbUrlDraft.trim(),
          supabaseAnonKey: sbKeyDraft.trim(),
          supabaseEmail: session.email,
          supabaseUserId: session.userId,
          supabaseAccessToken: session.accessToken,
          supabaseRefreshToken: session.refreshToken,
        });
        setSbPasswordDraft("");
        onNotify("Connected to Supabase");
      } else {
        const res = await signUpSupabase(
          sbUrlDraft,
          sbKeyDraft,
          sbEmailDraft,
          sbPasswordDraft
        );
        if (res.needsEmailConfirmation) {
          onNotify("Check your email to confirm signup, then Sign In");
        } else {
          await updateSettings({
            supabaseUrl: sbUrlDraft.trim(),
            supabaseAnonKey: sbKeyDraft.trim(),
            supabaseEmail: res.session.email,
            supabaseUserId: res.session.userId,
            supabaseAccessToken: res.session.accessToken,
            supabaseRefreshToken: res.session.refreshToken,
          });
          setSbPasswordDraft("");
          onNotify("Account created and connected");
        }
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setSyncBusy(false);
    }
  };

  const handlePushCloud = async () => {
    setSyncBusy(true);
    try {
      let creds = await withValidToken();
      const json = await exportFullBackupJSON();
      try {
        await pushSnapshotToSupabase(creds, json);
      } catch {
        if (!settings.supabaseRefreshToken) throw new Error("Session expired; please sign in again");
        const refreshed = await refreshSupabaseSession(
          creds.url,
          creds.anonKey,
          settings.supabaseRefreshToken
        );
        await updateSettings({
          supabaseAccessToken: refreshed.accessToken,
          supabaseRefreshToken: refreshed.refreshToken,
        });
        creds = { ...creds, accessToken: refreshed.accessToken };
        await pushSnapshotToSupabase(creds, json);
      }
      await updateSettings({ lastSyncedAt: Date.now() });
      onNotify("Synced local data to cloud");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Cloud push failed");
    } finally {
      setSyncBusy(false);
    }
  };

  const handlePullCloud = async () => {
    setSyncBusy(true);
    try {
      let creds = await withValidToken();
      let pulled = null;
      try {
        pulled = await pullSnapshotFromSupabase(creds);
      } catch {
        if (!settings.supabaseRefreshToken) throw new Error("Session expired; please sign in again");
        const refreshed = await refreshSupabaseSession(
          creds.url,
          creds.anonKey,
          settings.supabaseRefreshToken
        );
        await updateSettings({
          supabaseAccessToken: refreshed.accessToken,
          supabaseRefreshToken: refreshed.refreshToken,
        });
        creds = { ...creds, accessToken: refreshed.accessToken };
        pulled = await pullSnapshotFromSupabase(creds);
      }

      if (!pulled) {
        onNotify("No cloud snapshot found yet");
        return;
      }

      const authPreserve = {
        supabaseUrl: creds.url,
        supabaseAnonKey: creds.anonKey,
        supabaseEmail: settings.supabaseEmail,
        supabaseUserId: creds.userId,
        supabaseAccessToken: creds.accessToken,
        supabaseRefreshToken: settings.supabaseRefreshToken,
        lastSyncedAt: Date.now(),
      };
      await importFullBackupJSON(pulled.payloadJson);
      await updateSettings(authPreserve);
      onNotify("Restored latest cloud snapshot");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Cloud pull failed");
    } finally {
      setSyncBusy(false);
    }
  };

  const handleSignOutCloud = async () => {
    await updateSettings({
      supabaseUserId: undefined,
      supabaseAccessToken: undefined,
      supabaseRefreshToken: undefined,
    });
    onNotify("Signed out of cloud sync");
  };

  useEffect(() => {
    getBiometricStatus().then(setBiometricStatus);
  }, []);

  const handleSaveReminders = async () => {
    setReminderBusy(true);
    try {
      const res = await syncDailyReminder(dailyReminderDraft, dailyTimeDraft);
      await syncWeeklyReportReminder(weeklyReportReminderDraft);
      await updateSettings({
        dailyReminderEnabled: dailyReminderDraft,
        dailyReminderTime: dailyTimeDraft,
        billReminderEnabled: billReminderDraft,
        reportEmail: reportEmailDraft.trim() || undefined,
        weeklyReportReminder: weeklyReportReminderDraft,
      });
      setRemindersSheetOpen(false);
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not schedule reminder");
    } finally {
      setReminderBusy(false);
    }
  };

  const handleTestReminder = async () => {
    try {
      await sendTestNotification();
      onNotify("Test notification scheduled (fires in ~2s on Android)");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Notification failed");
    }
  };

  const handleSavePin = async () => {
    const clean = pinDraft.trim();
    if (!/^\d{4}$|^\d{6}$/.test(clean)) {
      onNotify("PIN must be 4 or 6 digits");
      return;
    }
    if (clean !== pinConfirm.trim()) {
      onNotify("PIN confirmation does not match");
      return;
    }
    const salt = generateSalt();
    const pinHash = await hashPin(clean, salt);
    await updateSettings({ pinHash, pinSalt: salt });
    setPinDraft("");
    setPinConfirm("");
    onNotify("PIN lock enabled");
  };

  const handleRemovePin = async () => {
    await updateSettings({
      pinHash: null,
      pinSalt: null,
      biometricCredentialId: null,
    });
    onNotify("PIN lock disabled");
  };

  const handleToggleBiometric = async (enable: boolean) => {
    if (!enable) {
      await updateSettings({ biometricCredentialId: null });
      onNotify("Biometric unlock disabled");
      return;
    }
    if (!settings.pinHash) {
      onNotify("Set a PIN first before enabling biometrics");
      return;
    }
    try {
      const credId = await registerBiometricCredential();
      await updateSettings({ biometricCredentialId: credId });
      onNotify("Biometric unlock enabled");
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Could not enable biometric unlock"
      );
    }
  };

  const handleSaveOcr = async () => {
    await updateSettings({
      ocrEngine: ocrEngineDraft,
      geminiApiKey: geminiKeyDraft.trim(),
    });
    setOcrSheetOpen(false);
    onNotify("OCR settings saved");
  };

  const openFxSheet = () => {
    const merged = { ...DEFAULT_FX_RATES, ...(settings.fxRates ?? {}) };
    const next: Record<string, string> = {};
    for (const [k, v] of Object.entries(merged)) {
      next[k] = String(v);
    }
    setFxDraft(next);
    setFxSheetOpen(true);
  };

  const handleSaveFx = async () => {
    const rates: Record<string, number> = {};
    for (const [k, v] of Object.entries(fxDraft)) {
      const num = Number.parseFloat(v);
      if (Number.isFinite(num) && num > 0) rates[k] = Math.round(num);
    }
    await updateSettings({ fxRates: rates, fxUpdatedAt: Date.now() });
    setFxSheetOpen(false);
    onNotify("Exchange rates updated");
  };

  const handleFetchLiveFx = async () => {
    setFxFetching(true);
    try {
      const res = await fetchLiveFxRates();
      const merged = { ...DEFAULT_FX_RATES, ...(settings.fxRates ?? {}), ...res.rates };
      const next: Record<string, string> = {};
      for (const [k, v] of Object.entries(merged)) {
        next[k] = String(v);
      }
      setFxDraft(next);
      await updateSettings({ fxRates: merged, fxUpdatedAt: res.updatedAt });
      void triggerHaptic("success");
      onNotify(`Live FX rates updated (${res.source})`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not fetch live FX rates");
    } finally {
      setFxFetching(false);
    }
  };

  const handleSaveAllowance = async (creditWallet = false) => {
    const parsed = parseIDRInput(allowanceDraft);
    if (parsed <= 0) return;
    await updateSettings({
      monthlyAllowance: parsed,
      cycleType: cycleTypeDraft,
      paydayDay: paydayDraft,
      defaultAllowanceWalletId: allowanceWalletDraft,
    });
    if (creditWallet && allowanceWalletDraft) {
      await depositAllowanceToWallet(allowanceWalletDraft, parsed);
    }
    setAllowanceSheetOpen(false);
    onNotify(
      creditWallet
        ? "Allowance updated and credited to wallet"
        : "Allowance settings updated"
    );
  };

  const startEditWallet = (wallet: Wallet) => {
    const currentBal = walletBalanceMap.get(wallet.id) ?? wallet.initialBalance;
    setEditingWalletId(wallet.id);
    setWalletName(wallet.name);
    setWalletInitialRaw(String(currentBal));
    setWalletIcon(wallet.icon);
    setWalletCategory(inferWalletCategory(wallet));
    setWalletAccountNumber(wallet.accountNumber ?? "");
    setWalletIsSavings(Boolean(wallet.isSavingsWallet));
  };

  const resetWalletDraft = () => {
    setEditingWalletId(null);
    setWalletName("");
    setWalletInitialRaw("0");
    setWalletIcon(WALLET_ICONS[0]);
    setWalletCategory("bank");
    setWalletAccountNumber("");
    setWalletIsSavings(false);
  };

  const handleSaveWallet = async () => {
    if (!walletName.trim()) return;
    const enteredAmount = parseIDRInput(walletInitialRaw);
    const cleanAcct = walletAccountNumber.trim() || undefined;

    if (editingWalletId) {
      const existing = wallets.find((w) => w.id === editingWalletId);
      if (!existing) return;
      const currentBal =
        walletBalanceMap.get(existing.id) ?? existing.initialBalance;
      const txDelta = currentBal - existing.initialBalance;
      await upsertWallet({
        id: existing.id,
        name: walletName.trim(),
        icon: walletIcon,
        category: walletCategory,
        accountNumber: cleanAcct,
        isSavingsWallet: walletIsSavings || undefined,
        initialBalance: enteredAmount - txDelta,
        sortOrder: existing.sortOrder,
      });
      resetWalletDraft();
      onNotify("Account details updated");
      return;
    }

    await upsertWallet({
      name: walletName.trim(),
      icon: walletIcon,
      category: walletCategory,
      accountNumber: cleanAcct,
      isSavingsWallet: walletIsSavings || undefined,
      initialBalance: enteredAmount,
      sortOrder: wallets.length,
    });
    resetWalletDraft();
    onNotify("Wallet added");
  };

  const handleAddTemplate = async () => {
    const amt = parseIDRInput(tplAmountRaw);
    if (!tplName.trim() || amt <= 0 || !tplBucketId || !tplWalletId) return;
    await upsertTemplate({
      name: tplName.trim(),
      amount: amt,
      bucketId: tplBucketId,
      walletId: tplWalletId,
      icon: "bolt",
      sortOrder: templates.length,
    });
    setTplName("");
    setTplAmountRaw("");
    onNotify("Quick template added");
  };

  const handleExportJSON = async () => {
    const json = await exportFullBackupJSON();
    const stamp = new Date().toISOString().slice(0, 10);
    triggerFileDownload(`alokasi-backup-${stamp}.json`, json, "application/json");
    void triggerHaptic("success");
    onNotify("JSON backup downloaded");
  };

  const handleExportDriveBackup = async () => {
    const json = await exportFullBackupJSON();
    const stamp = new Date().toISOString().slice(0, 10);
    const mode = await shareBackupToGoogleDrive(
      json,
      `alokasi-backup-${stamp}.json`
    );
    void triggerHaptic("success");
    onNotify(
      mode === "shared"
        ? "Pick Google Drive to upload your backup"
        : "JSON backup downloaded (upload to Google Drive)"
    );
  };

  const handleExportCSV = async () => {
    const csv = await exportTransactionsCSV();
    const stamp = new Date().toISOString().slice(0, 10);
    triggerFileDownload(`alokasi-transactions-${stamp}.csv`, csv, "text/csv;charset=utf-8");
    onNotify("CSV exported");
  };

  const handleImportJSON = async (file: File) => {
    try {
      const text = await file.text();
      await importFullBackupJSON(text);
      onNotify("Backup restored successfully");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed to restore backup");
    }
  };

  const handleInstallDesktopUpdate = async () => {
    const exeUrl = updateInfo?.windowsExeUrl;
    if (!exeUrl || !isAllowedUpdateUrl(exeUrl)) {
      if (updateInfo?.releaseUrl) {
        window.open(updateInfo.releaseUrl, "_blank", "noopener,noreferrer");
      }
      return;
    }
    setDownloadingUpdate(true);
    try {
      await downloadAndInstallDesktopUpdate(exeUrl);
      onNotify("Launching Windows installer...");
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Could not download desktop update"
      );
    } finally {
      setDownloadingUpdate(false);
    }
  };

  const handleReset = async () => {
    await resetAllData();
    setResetConfirmOpen(false);
    onNotify("App reset to defaults");
  };

  return (
    <div className="space-y-5 pb-4">
      <header className="flex items-center justify-between gap-3 pt-1 lg:border-b lg:border-border/60 lg:pb-4 lg:pt-0">
        <div className="flex items-center gap-3">
          {onBack && (
            <button
              type="button"
              aria-label="Back"
              onClick={onBack}
              className="inline-flex size-10 items-center justify-center rounded-full border border-border bg-surface text-foreground hover:bg-surface-high cursor-pointer lg:hidden"
            >
              <Icon name="arrow_back" size={20} />
            </button>
          )}
          <div>
            <h1 className="text-xl font-bold tracking-tight text-foreground lg:text-2xl">
              {t(settings.language, "settings.title")}
            </h1>
            <p className="text-xs text-muted">
              {t(settings.language, "settings.subtitle")}
            </p>
          </div>
        </div>
        <PageHelpButton page="settings" />
      </header>

      <div className="space-y-5 lg:grid lg:grid-cols-2 lg:items-start lg:gap-5 lg:space-y-0">
      {/* Allowance & Cycle */}
      <Card className="divide-y divide-border p-1">
        <button
          type="button"
          onClick={() => {
            setAllowanceDraft(String(settings.monthlyAllowance));
            setCycleTypeDraft(settings.cycleType);
            setPaydayDraft(settings.paydayDay);
            setAllowanceWalletDraft(
              settings.defaultAllowanceWalletId ?? wallets[0]?.id ?? "w_bank"
            );
            setAllowanceSheetOpen(true);
          }}
          className="flex w-full items-center justify-between px-3.5 py-3 text-left cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <Icon name="payments" size={20} className="text-primary" />
            <div>
              <p className="text-sm font-medium text-foreground">
                {t(settings.language, "settings.allowanceTitle")}
              </p>
              <p className="text-xs text-muted tabular-nums">
                {formatIDR(settings.monthlyAllowance, { masked: settings.privacyBlur })} ·{" "}
                {settings.cycleType} (day {settings.paydayDay})
              </p>
            </div>
          </div>
          <Icon name="chevron_right" size={18} className="text-muted" />
        </button>

        {onOpenBuckets && (
          <button
            type="button"
            onClick={onOpenBuckets}
            className="flex w-full items-center justify-between px-3.5 py-3 text-left cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <Icon name="pie_chart" size={20} className="text-primary" />
              <div>
                <p className="text-sm font-medium text-foreground">
                  {t(settings.language, "settings.bucketsTitle")}
                </p>
                <p className="text-xs text-muted">
                  {activeBuckets.length} {t(settings.language, "settings.bucketsDesc")}
                </p>
              </div>
            </div>
            <Icon name="chevron_right" size={18} className="text-muted" />
          </button>
        )}

        <button
          type="button"
          onClick={() => setWalletsSheetOpen(true)}
          className="flex w-full items-center justify-between px-3.5 py-3 text-left cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <Icon name="account_balance_wallet" size={20} className="text-info" />
            <div>
              <p className="text-sm font-medium text-foreground">
                {t(settings.language, "settings.walletsTitle")}
              </p>
              <p className="text-xs text-muted">{wallets.length} payment sources</p>
            </div>
          </div>
          <Icon name="chevron_right" size={18} className="text-muted" />
        </button>

        <button
          type="button"
          onClick={() => setTplSheetOpen(true)}
          className="flex w-full items-center justify-between px-3.5 py-3 text-left cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <Icon name="bolt" size={20} className="text-warning" />
            <div>
              <p className="text-sm font-medium text-foreground">
                {t(settings.language, "settings.templatesTitle")}
              </p>
              <p className="text-xs text-muted">{templates.length} 1-tap presets</p>
            </div>
          </div>
          <Icon name="chevron_right" size={18} className="text-muted" />
        </button>

        <button
          type="button"
          onClick={() => {
            setRuleBucketDraft(activeBuckets[0]?.id ?? "");
            setRuleWalletDraft(wallets[0]?.id ?? "");
            setRulesSheetOpen(true);
          }}
          className="flex w-full items-center justify-between px-3.5 py-3 text-left cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <Icon name="auto_awesome" size={20} className="text-primary" />
            <div>
              <p className="text-sm font-medium text-foreground">
                {t(settings.language, "settings.rulesTitle")}
              </p>
              <p className="text-xs text-muted">
                {merchantRules.length} learned keyword rules
              </p>
            </div>
          </div>
          <Icon name="chevron_right" size={18} className="text-muted" />
        </button>

        <button
          type="button"
          onClick={() => {
            setDailyReminderDraft(Boolean(settings.dailyReminderEnabled));
            setDailyTimeDraft(settings.dailyReminderTime ?? "20:30");
            setBillReminderDraft(settings.billReminderEnabled ?? true);
            setReportEmailDraft(settings.reportEmail ?? "");
            setWeeklyReportReminderDraft(Boolean(settings.weeklyReportReminder));
            setRemindersSheetOpen(true);
          }}
          className="flex w-full items-center justify-between px-3.5 py-3 text-left cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <Icon name="notifications_active" size={20} className="text-warning" />
            <div>
              <p className="text-sm font-medium text-foreground">
                {t(settings.language, "settings.remindersTitle")}
              </p>
              <p className="text-xs text-muted tabular-nums">
                {settings.dailyReminderEnabled
                  ? `Daily at ${settings.dailyReminderTime ?? "20:30"}`
                  : "Daily check-in off"}
              </p>
            </div>
          </div>
          <Icon name="chevron_right" size={18} className="text-muted" />
        </button>

        <button
          type="button"
          onClick={() => {
            void getBiometricStatus().then(setBiometricStatus);
            setSecuritySheetOpen(true);
          }}
          className="flex w-full items-center justify-between px-3.5 py-3 text-left cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <Icon name="lock" size={20} className="text-primary" />
            <div>
              <p className="text-sm font-medium text-foreground">
                {t(settings.language, "settings.securityTitle")}
              </p>
              <p className="text-xs text-muted">
                {settings.pinHash
                  ? settings.biometricCredentialId
                    ? "PIN + Biometric active"
                    : "PIN lock active"
                  : "Off"}
              </p>
            </div>
          </div>
          <Icon name="chevron_right" size={18} className="text-muted" />
        </button>

        {!isDesktop && (
          <button
            type="button"
            onClick={() => {
              setOcrEngineDraft(settings.ocrEngine ?? "offline");
              setGeminiKeyDraft(settings.geminiApiKey ?? "");
              setOcrSheetOpen(true);
            }}
            className="flex w-full items-center justify-between px-3.5 py-3 text-left cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <Icon name="document_scanner" size={20} className="text-info" />
              <div>
                <p className="text-sm font-medium text-foreground">
                  {t(settings.language, "settings.ocrTitle")}
                </p>
                <p className="text-xs text-muted">
                  {(settings.ocrEngine ?? "offline") === "gemini" && settings.geminiApiKey
                    ? "Gemini Vision + Offline fallback"
                    : "On-device Offline (Tesseract.js)"}
                </p>
              </div>
            </div>
            <Icon name="chevron_right" size={18} className="text-muted" />
          </button>
        )}

        <button
          type="button"
          onClick={openFxSheet}
          className="flex w-full items-center justify-between px-3.5 py-3 text-left cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <Icon name="currency_exchange" size={20} className="text-muted" />
            <div>
              <p className="text-sm font-medium text-foreground">
                {t(settings.language, "settings.fxTitle")}
              </p>
              <p className="text-xs text-muted">
                {settings.fxUpdatedAt
                  ? `Updated ${new Date(settings.fxUpdatedAt).toLocaleDateString("en-GB", {
                      day: "numeric",
                      month: "short",
                    })}${settings.fxAutoRefresh ? " · Auto daily" : ""}`
                  : "Live API & offline foreign currency to IDR rates"}
              </p>
            </div>
          </div>
          <Icon name="chevron_right" size={18} className="text-muted" />
        </button>

        <button
          type="button"
          onClick={openSyncSheet}
          className="flex w-full items-center justify-between px-3.5 py-3 text-left cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <Icon name="cloud_sync" size={20} className="text-primary" />
            <div>
              <p className="text-sm font-medium text-foreground">
                {t(settings.language, "settings.syncTitle")}
              </p>
              <p className="text-xs text-muted">
                {settings.githubGistToken && settings.githubUsername
                  ? `GitHub Gist · @${settings.githubUsername}`
                  : settings.supabaseAccessToken && settings.supabaseEmail
                    ? `Supabase · ${settings.supabaseEmail}`
                    : "GitHub Gist (never pauses) or Supabase"}
              </p>
            </div>
          </div>
          <Icon name="chevron_right" size={18} className="text-muted" />
        </button>
      </Card>

      {/* Appearance, Feedback & Language */}
      <Card className="space-y-4 p-4">
        <span className="block text-xs font-semibold uppercase tracking-wider text-muted">
          {t(settings.language, "settings.appearance")}
        </span>

        <div className="grid grid-cols-3 gap-2">
          {(
            [
              { id: "oled", label: "OLED Black" },
              { id: "light", label: "Light" },
              { id: "system", label: "System" },
            ] as Array<{ id: ThemeMode; label: string }>
          ).map((themeOpt) => (
            <button
              key={themeOpt.id}
              type="button"
              onClick={() => updateSettings({ theme: themeOpt.id })}
              className={cn(
                "rounded-2xl border py-2 text-xs font-semibold transition-colors cursor-pointer",
                settings.theme === themeOpt.id
                  ? "border-primary bg-primary/15 text-primary"
                  : "border-border bg-surface-high text-muted"
              )}
            >
              {themeOpt.label}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between border-t border-border pt-3">
          <div>
            <p className="text-sm font-medium text-foreground">
              {t(settings.language, "settings.privacyBlur")}
            </p>
            <p className="text-xs text-muted">
              {t(settings.language, "settings.privacyBlurDesc")}
            </p>
          </div>
          <Switch.Root
            checked={settings.privacyBlur}
            onCheckedChange={(checked) => updateSettings({ privacyBlur: checked })}
            className="relative h-7 w-12 shrink-0 rounded-full border border-border bg-surface-highest data-[state=checked]:border-primary data-[state=checked]:bg-primary cursor-pointer"
          >
            <Switch.Thumb className="block size-5 translate-x-1 rounded-full bg-foreground transition-transform duration-150 data-[state=checked]:translate-x-6 data-[state=checked]:bg-on-primary" />
          </Switch.Root>
        </div>

        {!isDesktop && (
          <div className="flex items-center justify-between border-t border-border pt-3">
            <div>
              <p className="text-sm font-medium text-foreground">
                {t(settings.language, "settings.haptics")}
              </p>
              <p className="text-xs text-muted">
                {t(settings.language, "settings.hapticsDesc")}
              </p>
            </div>
            <Switch.Root
              checked={settings.hapticsEnabled ?? true}
              onCheckedChange={(checked) => {
                void updateSettings({ hapticsEnabled: checked });
                if (checked) void triggerHaptic("light");
              }}
              className="relative h-7 w-12 shrink-0 rounded-full border border-border bg-surface-highest data-[state=checked]:border-primary data-[state=checked]:bg-primary cursor-pointer"
            >
              <Switch.Thumb className="block size-5 translate-x-1 rounded-full bg-foreground transition-transform duration-150 data-[state=checked]:translate-x-6 data-[state=checked]:bg-on-primary" />
            </Switch.Root>
          </div>
        )}

        <div className="flex items-center justify-between border-t border-border pt-3">
          <div>
            <p className="text-sm font-medium text-foreground">
              {t(settings.language, "settings.sound")}
            </p>
            <p className="text-xs text-muted">
              {t(settings.language, "settings.soundDesc")}
            </p>
          </div>
          <Switch.Root
            checked={settings.soundEffects ?? true}
            onCheckedChange={(checked) => {
              void updateSettings({ soundEffects: checked });
              if (checked) void triggerHaptic("success");
            }}
            className="relative h-7 w-12 shrink-0 rounded-full border border-border bg-surface-highest data-[state=checked]:border-primary data-[state=checked]:bg-primary cursor-pointer"
          >
            <Switch.Thumb className="block size-5 translate-x-1 rounded-full bg-foreground transition-transform duration-150 data-[state=checked]:translate-x-6 data-[state=checked]:bg-on-primary" />
          </Switch.Root>
        </div>

        <div className="flex items-center justify-between border-t border-border pt-3">
          <div>
            <p className="text-sm font-medium text-foreground">
              {t(settings.language, "settings.compactNumbers")}
            </p>
            <p className="text-xs text-muted">
              {t(settings.language, "settings.compactNumbersDesc")}
            </p>
          </div>
          <Switch.Root
            checked={settings.compactNumbers ?? true}
            onCheckedChange={(checked) => {
              void updateSettings({ compactNumbers: checked });
              void triggerHaptic("light");
            }}
            className="relative h-7 w-12 shrink-0 rounded-full border border-border bg-surface-highest data-[state=checked]:border-primary data-[state=checked]:bg-primary cursor-pointer"
          >
            <Switch.Thumb className="block size-5 translate-x-1 rounded-full bg-foreground transition-transform duration-150 data-[state=checked]:translate-x-6 data-[state=checked]:bg-on-primary" />
          </Switch.Root>
        </div>

        {!isDesktop && (
          <div className="flex items-center justify-between border-t border-border pt-3">
            <div>
              <p className="text-sm font-medium text-foreground">
                {t(settings.language, "settings.swipeActions")}
              </p>
              <p className="text-xs text-muted">
                {t(settings.language, "settings.swipeActionsDesc")}
              </p>
            </div>
            <Switch.Root
              checked={settings.swipeActionsEnabled ?? true}
              onCheckedChange={(checked) => {
                void updateSettings({ swipeActionsEnabled: checked });
                void triggerHaptic("light");
              }}
              className="relative h-7 w-12 shrink-0 rounded-full border border-border bg-surface-highest data-[state=checked]:border-primary data-[state=checked]:bg-primary cursor-pointer"
            >
              <Switch.Thumb className="block size-5 translate-x-1 rounded-full bg-foreground transition-transform duration-150 data-[state=checked]:translate-x-6 data-[state=checked]:bg-on-primary" />
            </Switch.Root>
          </div>
        )}

        <div className="flex items-center justify-between border-t border-border pt-3">
          <div>
            <p className="text-sm font-medium text-foreground">
              {t(settings.language, "settings.language")}
            </p>
            <p className="text-xs text-muted">
              {t(settings.language, "settings.languageDesc")}
            </p>
          </div>
          <div className="inline-flex rounded-full border border-border bg-surface-high p-0.5 text-xs font-semibold">
            {(
              [
                { id: "en", label: "EN" },
                { id: "id", label: "ID" },
              ] as Array<{ id: AppLanguage; label: string }>
            ).map((langOpt) => (
              <button
                key={langOpt.id}
                type="button"
                onClick={() => updateSettings({ language: langOpt.id })}
                className={cn(
                  "rounded-full px-3 py-1 transition-colors cursor-pointer",
                  (settings.language ?? "en") === langOpt.id
                    ? "bg-primary text-on-primary"
                    : "text-muted hover:text-foreground"
                )}
              >
                {langOpt.label}
              </button>
            ))}
          </div>
        </div>
      </Card>

      {/* Quick Log Defaults & Low-Balance Alerts */}
      <Card className="space-y-4 p-4">
        <span className="block text-xs font-semibold uppercase tracking-wider text-muted">
          {t(settings.language, "settings.quickLogAlerts")}
        </span>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-sm font-medium text-foreground">
                {t(settings.language, "settings.defaultWallet")}
              </p>
              <p className="text-xs text-muted">
                {t(settings.language, "settings.defaultWalletDesc")}
              </p>
            </div>
            <select
              aria-label="Default Quick-Log Wallet"
              value={settings.defaultQuickAddWalletId ?? ""}
              onChange={(e) =>
                updateSettings({
                  defaultQuickAddWalletId: e.target.value || undefined,
                })
              }
              className="max-w-[140px] shrink-0 rounded-xl border border-border bg-surface-high px-2.5 py-1.5 text-xs font-medium text-foreground outline-none"
            >
              <option value="">Auto (first)</option>
              {wallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="space-y-1.5 border-t border-border pt-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-sm font-medium text-foreground">
                {t(settings.language, "settings.defaultBucket")}
              </p>
              <p className="text-xs text-muted">
                {t(settings.language, "settings.defaultBucketDesc")}
              </p>
            </div>
            <select
              aria-label="Default Quick-Log Bucket"
              value={settings.defaultQuickAddBucketId ?? ""}
              onChange={(e) =>
                updateSettings({
                  defaultQuickAddBucketId: e.target.value || undefined,
                })
              }
              className="max-w-[140px] shrink-0 rounded-xl border border-border bg-surface-high px-2.5 py-1.5 text-xs font-medium text-foreground outline-none"
            >
              <option value="">Auto (first)</option>
              {activeBuckets.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="space-y-2 border-t border-border pt-3">
          <div>
            <p className="text-sm font-medium text-foreground">
              {t(settings.language, "settings.lowBalanceTitle")}
            </p>
            <p className="text-xs text-muted">
              {t(settings.language, "settings.lowBalanceDesc")}
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[
              { label: "Off", val: 0 },
              { label: "Rp 25rb", val: 25_000 },
              { label: "Rp 50rb", val: 50_000 },
              { label: "Rp 100rb", val: 100_000 },
              { label: "Rp 250rb", val: 250_000 },
            ].map((opt) => {
              const current = settings.lowBalanceThreshold ?? 50_000;
              const active = current === opt.val;
              return (
                <button
                  key={opt.val}
                  type="button"
                  onClick={() => {
                    void triggerHaptic("light");
                    void updateSettings({ lowBalanceThreshold: opt.val });
                  }}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs font-semibold transition-colors cursor-pointer",
                    active
                      ? "border-primary bg-primary/15 text-primary"
                      : "border-border bg-surface-high text-muted hover:text-foreground"
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between pt-1">
            <div>
              <p className="text-xs font-medium text-foreground">
                {t(settings.language, "settings.lowBalanceIncludeEwallet")}
              </p>
              <p className="text-[11px] text-muted">
                {t(settings.language, "settings.lowBalanceIncludeEwalletDesc")}
              </p>
            </div>
            <Switch.Root
              checked={settings.lowBalanceIncludeEwallet ?? false}
              onCheckedChange={(checked) => {
                void updateSettings({ lowBalanceIncludeEwallet: checked });
                void triggerHaptic("light");
              }}
              className="relative h-6 w-11 shrink-0 rounded-full border border-border bg-surface-highest data-[state=checked]:border-primary data-[state=checked]:bg-primary cursor-pointer"
            >
              <Switch.Thumb className="block size-4 translate-x-1 rounded-full bg-foreground transition-transform duration-150 data-[state=checked]:translate-x-5.5 data-[state=checked]:bg-on-primary" />
            </Switch.Root>
          </div>
        </div>
      </Card>

      {/* Desktop App Settings (Windows / Tauri & Wide Screens) */}
      {isDesktop && (
        <Card className="space-y-4 p-4">
          <div className="flex items-center gap-2">
            <Icon name="desktop_windows" size={17} className="text-primary" />
            <span className="text-xs font-semibold uppercase tracking-wider text-muted">
              {t(settings.language, "settings.desktopTitle")}
            </span>
          </div>

          {inTauri && (
            <>
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-foreground">
                    {t(settings.language, "settings.customTitlebar")}
                  </p>
                  <p className="text-xs text-muted">
                    {t(settings.language, "settings.customTitlebarDesc")}
                  </p>
                </div>
                <Switch.Root
                  checked={settings.desktopCustomTitlebar ?? true}
                  onCheckedChange={(checked) => {
                    void updateSettings({ desktopCustomTitlebar: checked });
                  }}
                  className="relative h-7 w-12 shrink-0 rounded-full border border-border bg-surface-highest data-[state=checked]:border-primary data-[state=checked]:bg-primary cursor-pointer"
                >
                  <Switch.Thumb className="block size-5 translate-x-1 rounded-full bg-foreground transition-transform duration-150 data-[state=checked]:translate-x-6 data-[state=checked]:bg-on-primary" />
                </Switch.Root>
              </div>

              <div className="flex items-center justify-between border-t border-border pt-3">
                <div>
                  <p className="text-sm font-medium text-foreground">
                    {t(settings.language, "settings.minimizeToTray")}
                  </p>
                  <p className="text-xs text-muted">
                    {t(settings.language, "settings.minimizeToTrayDesc")}
                  </p>
                </div>
                <Switch.Root
                  checked={settings.desktopMinimizeToTray ?? true}
                  onCheckedChange={(checked) => {
                    void updateSettings({ desktopMinimizeToTray: checked });
                  }}
                  className="relative h-7 w-12 shrink-0 rounded-full border border-border bg-surface-highest data-[state=checked]:border-primary data-[state=checked]:bg-primary cursor-pointer"
                >
                  <Switch.Thumb className="block size-5 translate-x-1 rounded-full bg-foreground transition-transform duration-150 data-[state=checked]:translate-x-6 data-[state=checked]:bg-on-primary" />
                </Switch.Root>
              </div>

              <div className="flex items-center justify-between border-t border-border pt-3">
                <div>
                  <p className="text-sm font-medium text-foreground">
                    {t(settings.language, "settings.alwaysOnTop")}
                  </p>
                  <p className="text-xs text-muted">
                    {t(settings.language, "settings.alwaysOnTopDesc")}
                  </p>
                </div>
                <Switch.Root
                  checked={settings.desktopAlwaysOnTop ?? false}
                  onCheckedChange={(checked) => {
                    void updateSettings({ desktopAlwaysOnTop: checked });
                  }}
                  className="relative h-7 w-12 shrink-0 rounded-full border border-border bg-surface-highest data-[state=checked]:border-primary data-[state=checked]:bg-primary cursor-pointer"
                >
                  <Switch.Thumb className="block size-5 translate-x-1 rounded-full bg-foreground transition-transform duration-150 data-[state=checked]:translate-x-6 data-[state=checked]:bg-on-primary" />
                </Switch.Root>
              </div>
            </>
          )}

          <div
            className={cn(
              "flex items-center justify-between",
              inTauri && "border-t border-border pt-3"
            )}
          >
            <div>
              <p className="text-sm font-medium text-foreground">
                {t(settings.language, "settings.startSidebarCollapsed")}
              </p>
              <p className="text-xs text-muted">
                {t(settings.language, "settings.startSidebarCollapsedDesc")}
              </p>
            </div>
            <Switch.Root
              checked={settings.desktopStartSidebarCollapsed ?? false}
              onCheckedChange={(checked) => {
                void updateSettings({ desktopStartSidebarCollapsed: checked });
              }}
              className="relative h-7 w-12 shrink-0 rounded-full border border-border bg-surface-highest data-[state=checked]:border-primary data-[state=checked]:bg-primary cursor-pointer"
            >
              <Switch.Thumb className="block size-5 translate-x-1 rounded-full bg-foreground transition-transform duration-150 data-[state=checked]:translate-x-6 data-[state=checked]:bg-on-primary" />
            </Switch.Root>
          </div>

          {inTauri && (
            <Button
              variant="danger"
              size="sm"
              className="w-full"
              onClick={() => void desktopQuitApp()}
            >
              <Icon name="power_settings_new" size={16} />
              <span>{t(settings.language, "settings.quitDesktop")}</span>
            </Button>
          )}
        </Card>
      )}

      {/* Data & Backup */}
      <Card className="space-y-3 p-4">
        <span className="block text-xs font-semibold uppercase tracking-wider text-muted">
          {t(settings.language, "settings.dataBackup")}
        </span>

        {!isDesktop && (
          <Button
            variant="primary"
            size="sm"
            className="w-full"
            onClick={handleExportDriveBackup}
          >
            <Icon name="add_to_drive" size={16} />
            <span>{t(settings.language, "settings.backupDrive")}</span>
          </Button>
        )}

        <div className="grid grid-cols-2 gap-2">
          <Button variant="tonal" size="sm" onClick={handleExportJSON}>
            <Icon name="download" size={16} />
            <span>{t(settings.language, "settings.jsonFile")}</span>
          </Button>
          <Button variant="tonal" size="sm" onClick={handleExportCSV}>
            <Icon name="table_view" size={16} />
            <span>{t(settings.language, "settings.csvExport")}</span>
          </Button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleImportJSON(file);
            e.target.value = "";
          }}
        />

        <Button
          variant="outline"
          size="sm"
          className="w-full"
          onClick={() => fileInputRef.current?.click()}
        >
          <Icon name="upload" size={16} />
          <span>{t(settings.language, "settings.restoreBackup")}</span>
        </Button>

        <Button
          variant="danger"
          size="sm"
          className="w-full"
          onClick={() => setResetConfirmOpen(true)}
        >
          <Icon name="restart_alt" size={16} />
          <span>{t(settings.language, "settings.resetApp")}</span>
        </Button>
      </Card>

      {/* App Version & Updates */}
      <Card className="space-y-3 p-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-semibold text-foreground">
              {inTauri ? `Alokasi Desktop v${installedVersion}` : `Alokasi v${installedVersion}`}
            </p>
            <p className="text-xs text-muted">
              {inTauri
                ? "Windows Desktop · Built by KuahCurry"
                : Capacitor.isNativePlatform()
                  ? nativeBuildInfo?.isDebugBuild
                    ? "Android Debug APK (Dev Key)"
                    : nativeBuildInfo
                      ? "Android Release APK · Seamless updates"
                      : "Android Native APK"
                  : "Web / PWA · Built by KuahCurry"}
            </p>
          </div>
          <Button
            variant="tonal"
            size="sm"
            disabled={checkingUpdate || downloadingUpdate}
            onClick={handleCheckUpdate}
          >
            <Icon name="system_update" size={16} />
            <span>
              {checkingUpdate ? "Checking..." : t(settings.language, "settings.checkUpdate")}
            </span>
          </Button>
        </div>

        {Capacitor.isNativePlatform() && nativeBuildInfo?.isDebugBuild && (
          <div className="rounded-2xl border border-warning/35 bg-warning/10 p-3 text-xs text-muted">
            <p className="flex items-center gap-1.5 font-semibold text-warning">
              <Icon name="key" size={15} />
              <span>Debug Build Signature Active</span>
            </p>
            <p className="mt-1">
              GitHub Actions signs debug APKs with a temporary key on each build, causing Android&apos;s &quot;App not installed&quot; error on update. Add your 4 <code className="text-foreground">ANDROID_KEYSTORE_*</code> GitHub Secrets, push your data to GitHub Gist, uninstall this debug APK once, and install the signed Release APK so all future updates install cleanly in-place.
            </p>
          </div>
        )}

        {updateInfo?.hasUpdate && isDesktop && (
          inTauri && updateInfo.windowsExeUrl ? (
            <div className="space-y-2">
              <Button
                variant="primary"
                className="w-full"
                disabled={downloadingUpdate}
                onClick={handleInstallDesktopUpdate}
              >
                <Icon name="download" size={16} />
                <span>
                  {downloadingUpdate
                    ? `Downloading v${updateInfo.latestVersion}...`
                    : `Download & Install Update (v${updateInfo.latestVersion})`}
                </span>
              </Button>
              <a
                href={updateInfo.releaseUrl || updateInfo.windowsExeUrl || undefined}
                target="_blank"
                rel="noreferrer"
                className="block text-center text-[11px] font-medium text-muted underline-offset-2 hover:text-foreground hover:underline"
              >
                Or open release page in browser
              </a>
            </div>
          ) : (
            (updateInfo.releaseUrl || updateInfo.windowsExeUrl || updateInfo.apkUrl) && (
              <a
                href={updateInfo.releaseUrl || updateInfo.windowsExeUrl || updateInfo.apkUrl || undefined}
                target="_blank"
                rel="noreferrer"
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-2.5 text-xs font-semibold text-on-primary transition-opacity hover:opacity-90"
              >
                <Icon name="open_in_new" size={16} />
                <span>Download Desktop Update (v{updateInfo.latestVersion})</span>
              </a>
            )
          )
        )}

        {updateInfo?.hasUpdate && !isDesktop && updateInfo.apkUrl && (
          <div className="space-y-2">
            <Button
              variant="primary"
              className="w-full"
              disabled={downloadingUpdate}
              onClick={handleInstallUpdate}
            >
              <Icon name="download" size={16} />
              <span>
                {downloadingUpdate
                  ? downloadProgress && downloadProgress.progress >= 0
                    ? `Downloading v${updateInfo.latestVersion} (${downloadProgress.progress}%)`
                    : `Downloading v${updateInfo.latestVersion}...`
                  : Capacitor.isNativePlatform()
                    ? `Download & Install In-App (v${updateInfo.latestVersion})`
                    : `Download APK (v${updateInfo.latestVersion})`}
              </span>
            </Button>

            {downloadingUpdate && downloadProgress && (
              <div className="space-y-1">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-high">
                  <div
                    className="h-full rounded-full bg-primary transition-all duration-150"
                    style={{
                      width: `${
                        downloadProgress.progress >= 0
                          ? Math.max(4, Math.min(100, downloadProgress.progress))
                          : 35
                      }%`,
                    }}
                  />
                </div>
                {downloadProgress.totalBytes > 0 && (
                  <p className="text-right text-[11px] text-muted tabular-nums">
                    {formatMegabytes(downloadProgress.downloadedBytes)} /{" "}
                    {formatMegabytes(downloadProgress.totalBytes)}
                  </p>
                )}
              </div>
            )}

            <a
              href={updateInfo.releaseUrl || updateInfo.apkUrl}
              target="_blank"
              rel="noreferrer"
              className="block text-center text-[11px] font-medium text-muted underline-offset-2 hover:text-foreground hover:underline"
            >
              Or open release page in browser
            </a>
          </div>
        )}

        {onOpenWhatsNew && (
          <button
            type="button"
            onClick={() => {
              void triggerHaptic("light");
              onOpenWhatsNew();
            }}
            className="flex w-full items-center justify-between rounded-2xl border border-border bg-surface-high/60 px-3.5 py-2.5 text-left transition-colors hover:bg-surface-high cursor-pointer"
          >
            <div className="flex items-center gap-2.5">
              <Icon name="new_releases" size={18} className="text-primary" />
              <div>
                <p className="text-xs font-semibold text-foreground">
                  {t(settings.language, "settings.whatsNew")}
                </p>
                <p className="text-[11px] text-muted">
                  {t(settings.language, "settings.whatsNewDesc")}
                </p>
              </div>
            </div>
            <Icon name="chevron_right" size={18} className="text-muted" />
          </button>
        )}

        {Capacitor.isNativePlatform() && (
          <button
            type="button"
            onClick={() => setWidgetGuideOpen(true)}
            className="flex w-full items-center justify-between rounded-2xl border border-border bg-surface-high/60 px-3.5 py-2.5 text-left transition-colors hover:bg-surface-high cursor-pointer"
          >
            <div className="flex items-center gap-2.5">
              <Icon name="widgets" size={18} className="text-primary" />
              <div>
                <p className="text-xs font-semibold text-foreground">
                  Home-Screen Widget &amp; Shortcuts
                </p>
                <p className="text-[11px] text-muted">
                  Add 1-tap + Rp launcher shortcut
                </p>
              </div>
            </div>
            <Icon name="chevron_right" size={18} className="text-muted" />
          </button>
        )}
      </Card>

      {/* Minimalist App Footer */}
      <footer className="flex flex-col items-center gap-1.5 py-3 text-center lg:col-span-2">
        <div className="flex items-center gap-2">
          <AlokasiLogo size={20} />
          <span className="text-xs font-semibold text-foreground">
            Alokasi v{installedVersion} · by KuahCurry
          </span>
        </div>
        <p className="text-[11px] text-muted">
          Private · Offline-First · Saved on your device
        </p>
      </footer>
      </div>

      {/* Allowance Sheet */}
      <Sheet
        open={allowanceSheetOpen}
        onOpenChange={setAllowanceSheetOpen}
        title="Allowance & Cycle"
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold uppercase text-muted">
              Allowance Amount (IDR)
            </label>
            <input
              type="text"
              inputMode="numeric"
              value={allowanceDraft}
              onChange={(e) => setAllowanceDraft(e.target.value)}
              className="w-full rounded-2xl border border-border bg-surface-high px-3.5 py-2.5 text-base font-bold text-foreground tabular-nums outline-none focus:border-primary"
            />
          </div>

          <div className="grid grid-cols-3 gap-2">
            {(["monthly", "biweekly", "weekly"] as CycleType[]).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCycleTypeDraft(c)}
                className={cn(
                  "rounded-2xl border py-2 text-xs font-semibold capitalize cursor-pointer",
                  cycleTypeDraft === c
                    ? "border-primary bg-primary/15 text-primary"
                    : "border-border bg-surface-high text-muted"
                )}
              >
                {c}
              </button>
            ))}
          </div>

          {cycleTypeDraft === "monthly" && (
            <div className="flex items-center justify-between rounded-2xl border border-border bg-surface-high px-3.5 py-2.5">
              <span className="text-sm font-medium text-foreground">Payday Day (1-31)</span>
              <NumericInput
                min={1}
                max={31}
                emptyFallback={1}
                value={paydayDraft}
                onValueChange={setPaydayDraft}
                aria-label="Payday day"
                className="w-16 rounded-xl border border-border bg-surface px-2 py-1 text-center text-sm font-semibold tabular-nums outline-none"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-xs font-semibold uppercase text-muted">
              Default Allowance Bank / Wallet
            </label>
            <select
              value={allowanceWalletDraft}
              onChange={(e) => setAllowanceWalletDraft(e.target.value)}
              className="w-full rounded-2xl border border-border bg-surface-high px-3.5 py-2.5 text-sm text-foreground outline-none focus:border-primary"
            >
              {wallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <Button
              variant="primary"
              className="w-full"
              onClick={() => handleSaveAllowance(false)}
            >
              <span>Save Monthly Target</span>
            </Button>
            <button
              type="button"
              onClick={() => handleSaveAllowance(true)}
              className="w-full rounded-full border border-border py-2 text-xs font-medium text-muted hover:text-foreground cursor-pointer"
            >
              Also credit selected wallet once
            </button>
            <p className="text-center text-[11px] text-muted">
              Tip: Save Monthly Target only, then log salary into BRI or BSI via Quick Log -&gt; Income -&gt; Allowance Target.
            </p>
          </div>
        </div>
      </Sheet>

      {/* Reminders & Notifications Sheet */}
      <Sheet
        open={remindersSheetOpen}
        onOpenChange={setRemindersSheetOpen}
        title="Reminders & Notifications"
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-2xl border border-border bg-surface-high px-3.5 py-3">
            <div>
              <p className="text-sm font-medium text-foreground">Daily Check-In</p>
              <p className="text-xs text-muted">Remind me to log expenses every day</p>
            </div>
            <Switch.Root
              checked={dailyReminderDraft}
              onCheckedChange={setDailyReminderDraft}
              className="relative h-7 w-12 shrink-0 rounded-full border border-border bg-surface-highest data-[state=checked]:border-primary data-[state=checked]:bg-primary cursor-pointer"
            >
              <Switch.Thumb className="block size-5 translate-x-1 rounded-full bg-foreground transition-transform duration-150 data-[state=checked]:translate-x-6 data-[state=checked]:bg-on-primary" />
            </Switch.Root>
          </div>

          {dailyReminderDraft && (
            <div className="flex items-center justify-between rounded-2xl border border-border bg-surface-high px-3.5 py-2.5">
              <span className="text-sm font-medium text-foreground">Reminder Time</span>
              <input
                type="time"
                value={dailyTimeDraft}
                onChange={(e) => setDailyTimeDraft(e.target.value)}
                className="rounded-xl border border-border bg-surface px-2.5 py-1 text-sm font-semibold text-foreground tabular-nums outline-none"
              />
            </div>
          )}

          <div className="flex items-center justify-between rounded-2xl border border-border bg-surface-high px-3.5 py-3">
            <div>
              <p className="text-sm font-medium text-foreground">
                Due Recurring Bill Alerts
              </p>
              <p className="text-xs text-muted">
                Show due bill banner on Home dashboard
              </p>
            </div>
            <Switch.Root
              checked={billReminderDraft}
              onCheckedChange={setBillReminderDraft}
              className="relative h-7 w-12 shrink-0 rounded-full border border-border bg-surface-highest data-[state=checked]:border-primary data-[state=checked]:bg-primary cursor-pointer"
            >
              <Switch.Thumb className="block size-5 translate-x-1 rounded-full bg-foreground transition-transform duration-150 data-[state=checked]:translate-x-6 data-[state=checked]:bg-on-primary" />
            </Switch.Root>
          </div>

          <div className="space-y-2.5 border-t border-border pt-3">
            <span className="block text-xs font-semibold uppercase tracking-wider text-muted">
              Weekly &amp; Monthly Email Reports
            </span>

            <div className="space-y-1">
              <label className="text-[11px] text-muted">
                Recipient Email (pre-fills 1-tap Email Report in Insights)
              </label>
              <input
                type="email"
                value={reportEmailDraft}
                onChange={(e) => setReportEmailDraft(e.target.value)}
                placeholder="you@gmail.com"
                className="w-full rounded-2xl border border-border bg-surface-high px-3.5 py-2 text-sm text-foreground outline-none focus:border-primary"
              />
            </div>

            <div className="flex items-center justify-between rounded-2xl border border-border bg-surface-high px-3.5 py-3">
              <div>
                <p className="text-sm font-medium text-foreground">
                  Sunday Weekly Report Reminder
                </p>
                <p className="text-xs text-muted">
                  Local reminder every Sunday at 20:00
                </p>
              </div>
              <Switch.Root
                checked={weeklyReportReminderDraft}
                onCheckedChange={setWeeklyReportReminderDraft}
                className="relative h-7 w-12 shrink-0 rounded-full border border-border bg-surface-highest data-[state=checked]:border-primary data-[state=checked]:bg-primary cursor-pointer"
              >
                <Switch.Thumb className="block size-5 translate-x-1 rounded-full bg-foreground transition-transform duration-150 data-[state=checked]:translate-x-6 data-[state=checked]:bg-on-primary" />
              </Switch.Root>
            </div>

            <div className="rounded-2xl border border-border bg-surface-high p-3 text-[11px] leading-relaxed text-muted">
              <p className="font-semibold text-foreground">
                Automatic Background Emails (GitHub Actions + Gist)
              </p>
              <p className="mt-1">
                With GitHub Gist Sync enabled, add{" "}
                <code className="text-foreground">ALOKASI_GIST_ID</code>,{" "}
                <code className="text-foreground">ALOKASI_GIST_TOKEN</code>,{" "}
                <code className="text-foreground">GMAIL_USER</code>,{" "}
                <code className="text-foreground">GMAIL_APP_PASSWORD</code>, and{" "}
                <code className="text-foreground">REPORT_RECIPIENT_EMAIL</code> to your
                repo Secrets to receive automated Sunday Weekly &amp; 1st-of-month
                Monthly HTML reports.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <Button variant="tonal" onClick={handleTestReminder}>
              <Icon name="notifications" size={16} />
              <span>Test Alert</span>
            </Button>
            <Button
              variant="primary"
              disabled={reminderBusy}
              onClick={handleSaveReminders}
            >
              <span>{reminderBusy ? "Saving..." : "Save Schedule"}</span>
            </Button>
          </div>
        </div>
      </Sheet>

      {/* Wallets Sheet */}
      <Sheet
        open={walletsSheetOpen}
        onOpenChange={(open) => {
          if (!open) resetWalletDraft();
          setWalletsSheetOpen(open);
        }}
        title="Manage Wallets & Accounts"
      >
        <div className="space-y-4">
          <div className="space-y-2">
            {wallets.map((w) => {
              const currentBal = walletBalanceMap.get(w.id) ?? w.initialBalance;
              const cat = inferWalletCategory(w);
              const meta = WALLET_CATEGORY_META[cat];
              return (
                <div
                  key={w.id}
                  className={cn(
                    "flex items-center justify-between rounded-2xl border bg-surface-high px-3.5 py-2.5",
                    editingWalletId === w.id ? "border-primary" : "border-border"
                  )}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Icon name={w.icon} size={18} className={cn("shrink-0", meta.accentText)} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-sm font-medium text-foreground">
                          {w.name}
                        </p>
                        <span
                          className={cn(
                            "shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase",
                            meta.accentBg,
                            meta.accentText
                          )}
                        >
                          {settings.language === "id" ? meta.idLabel : meta.enLabel}
                        </span>
                        {w.isSavingsWallet && (
                          <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-primary/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-primary">
                            <Icon name="savings" size={10} />
                            <span>{t(settings.language, "wallets.savingsBadge")}</span>
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-muted tabular-nums">
                        {formatIDR(currentBal)}
                        {w.accountNumber ? ` · ${w.accountNumber}` : ""}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      aria-label={`Edit ${w.name}`}
                      onClick={() => startEditWallet(w)}
                      className="text-muted hover:text-primary cursor-pointer"
                    >
                      <Icon name="edit" size={18} />
                    </button>
                    {wallets.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Delete ${w.name}`}
                        onClick={() =>
                          setConfirmAction({
                            title: `Delete "${w.name}"?`,
                            description:
                              "This account will be removed from future wallet lists.",
                            confirmLabel: "Delete Wallet",
                            run: async () => {
                              if (editingWalletId === w.id) resetWalletDraft();
                              await deleteWallet(w.id);
                              onNotify(`Deleted "${w.name}"`);
                            },
                          })
                        }
                        className="text-muted hover:text-danger cursor-pointer"
                      >
                        <Icon name="delete" size={18} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="space-y-2.5 border-t border-border pt-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase text-muted">
                {editingWalletId ? "Edit Account" : "Add Wallet"}
              </p>
              {editingWalletId && (
                <button
                  type="button"
                  onClick={resetWalletDraft}
                  className="text-xs font-medium text-muted hover:text-foreground cursor-pointer"
                >
                  Cancel edit
                </button>
              )}
            </div>
            <input
              type="text"
              value={walletName}
              onChange={(e) => setWalletName(e.target.value)}
              placeholder="e.g., GoPay, BCA, Cash, SPayLater"
              className="w-full rounded-2xl border border-border bg-surface-high px-3.5 py-2 text-sm outline-none focus:border-primary"
            />
            <div className="space-y-1">
              <label className="text-[11px] text-muted">Payment Method Type</label>
              <div className="grid grid-cols-4 gap-1.5">
                {WALLET_CATEGORY_ORDER.map((cat) => {
                  const meta = WALLET_CATEGORY_META[cat];
                  const active = walletCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        setWalletCategory(cat);
                        if (!editingWalletId) {
                          setWalletIcon(meta.icon);
                        }
                      }}
                      className={cn(
                        "flex flex-col items-center gap-0.5 rounded-xl border py-2 text-[11px] font-semibold transition-colors cursor-pointer",
                        active
                          ? cn(meta.accentBorder, meta.accentBg, meta.accentText)
                          : "border-border bg-surface-high text-muted hover:text-foreground"
                      )}
                    >
                      <Icon name={meta.icon} size={15} />
                      <span>{settings.language === "id" ? meta.idLabel : meta.enLabel}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-[11px] text-muted">
                Account / Rekening / Phone Number (optional, for fast copy)
              </label>
              <input
                type="text"
                value={walletAccountNumber}
                onChange={(e) => setWalletAccountNumber(e.target.value)}
                placeholder="e.g., 1234567890 or 0812..."
                className="w-full rounded-2xl border border-border bg-surface-high px-3.5 py-2 font-mono text-xs outline-none focus:border-primary"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] text-muted">
                {editingWalletId ? "Current Balance (IDR)" : "Starting Balance (IDR)"}
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={walletInitialRaw}
                onChange={(e) => setWalletInitialRaw(e.target.value)}
                placeholder="Starting balance (IDR)"
                className="w-full rounded-2xl border border-border bg-surface-high px-3.5 py-2 text-sm tabular-nums outline-none focus:border-primary"
              />
            </div>
            <div className="flex gap-2">
              {WALLET_ICONS.map((ic) => (
                <button
                  key={ic}
                  type="button"
                  onClick={() => setWalletIcon(ic)}
                  className={cn(
                    "flex size-10 items-center justify-center rounded-xl border cursor-pointer",
                    walletIcon === ic
                      ? "border-primary bg-primary/15 text-primary"
                      : "border-border bg-surface-high text-muted"
                  )}
                >
                  <Icon name={ic} size={18} />
                </button>
              ))}
            </div>
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-primary/25 bg-primary/8 px-3.5 py-2.5">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-foreground">
                  {t(settings.language, "wallets.savingsWalletToggle")}
                </p>
                <p className="text-[11px] text-muted">
                  {t(settings.language, "wallets.savingsWalletDesc")}
                </p>
              </div>
              <Switch.Root
                checked={walletIsSavings}
                onCheckedChange={setWalletIsSavings}
                className="relative h-6 w-11 shrink-0 rounded-full border border-border bg-surface-highest data-[state=checked]:border-primary data-[state=checked]:bg-primary cursor-pointer"
              >
                <Switch.Thumb className="block size-4 translate-x-1 rounded-full bg-foreground transition-transform duration-150 data-[state=checked]:translate-x-5.5 data-[state=checked]:bg-on-primary" />
              </Switch.Root>
            </div>
            <Button variant="primary" className="w-full" onClick={handleSaveWallet}>
              <span>{editingWalletId ? "Save Changes" : "Add Wallet"}</span>
            </Button>
          </div>
        </div>
      </Sheet>

      {/* Templates Sheet */}
      <Sheet
        open={tplSheetOpen}
        onOpenChange={setTplSheetOpen}
        title="Quick Templates"
      >
        <div className="space-y-4">
          <div className="space-y-2">
            {templates.map((t) => (
              <div
                key={t.id}
                className="flex items-center justify-between rounded-2xl border border-border bg-surface-high px-3.5 py-2.5"
              >
                <div>
                  <p className="text-sm font-medium text-foreground">{t.name}</p>
                  <p className="text-xs text-muted tabular-nums">
                    {formatIDR(t.amount)}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={`Delete ${t.name}`}
                  onClick={() =>
                    setConfirmAction({
                      title: `Delete Template "${t.name}"?`,
                      description: "This 1-tap preset will be removed from Quick Log.",
                      confirmLabel: "Delete",
                      run: async () => {
                        await deleteTemplate(t.id);
                        onNotify(`Deleted "${t.name}"`);
                      },
                    })
                  }
                  className="text-muted hover:text-danger cursor-pointer"
                >
                  <Icon name="delete" size={18} />
                </button>
              </div>
            ))}
          </div>

          <div className="space-y-2.5 border-t border-border pt-3">
            <p className="text-xs font-semibold uppercase text-muted">New Template</p>
            <input
              type="text"
              value={tplName}
              onChange={(e) => setTplName(e.target.value)}
              placeholder="Template name (e.g., Grab, Coffee)"
              className="w-full rounded-2xl border border-border bg-surface-high px-3.5 py-2 text-sm outline-none"
            />
            <input
              type="text"
              inputMode="numeric"
              value={tplAmountRaw}
              onChange={(e) => setTplAmountRaw(e.target.value)}
              placeholder="Amount (e.g., 25000 or 25rb)"
              className="w-full rounded-2xl border border-border bg-surface-high px-3.5 py-2 text-sm tabular-nums outline-none"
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
            <Button variant="primary" className="w-full" onClick={handleAddTemplate}>
              <span>Add Template</span>
            </Button>
          </div>
        </div>
      </Sheet>

      {/* Reset Confirm Sheet */}
      <Sheet
        open={resetConfirmOpen}
        onOpenChange={setResetConfirmOpen}
        title="Reset Local Data?"
        description="This permanently erases all local transactions, buckets, and custom settings."
      >
        <div className="space-y-4">
          <p className="text-sm text-muted text-pretty">
            Export a JSON backup first if you want to keep your records. This action cannot be undone.
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            <Button variant="tonal" onClick={() => setResetConfirmOpen(false)}>
              <span>Cancel</span>
            </Button>
            <Button variant="danger" onClick={handleReset}>
              <span>Erase & Reset</span>
            </Button>
          </div>
        </div>
      </Sheet>

      {/* Security & App Lock Sheet */}
      <Sheet
        open={securitySheetOpen}
        onOpenChange={setSecuritySheetOpen}
        title="Security & App Lock"
      >
        <div className="space-y-4">
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">
              {settings.pinHash ? "Change PIN (4 or 6 digits)" : "Set 4 or 6 Digit PIN"}
            </p>
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={pinDraft}
              onChange={(e) => setPinDraft(e.target.value.replace(/\D/g, ""))}
              placeholder="Enter 4 or 6 digits"
              className="w-full rounded-2xl border border-border bg-surface-high px-3.5 py-2.5 text-sm tabular-nums outline-none"
            />
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={pinConfirm}
              onChange={(e) => setPinConfirm(e.target.value.replace(/\D/g, ""))}
              placeholder="Confirm PIN"
              className="w-full rounded-2xl border border-border bg-surface-high px-3.5 py-2.5 text-sm tabular-nums outline-none"
            />
            <div className="flex gap-2">
              {settings.pinHash && (
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() =>
                    setConfirmAction({
                      title: "Disable PIN & Biometric Lock?",
                      description:
                        "Anyone holding your unlocked phone will be able to open Alokasi directly.",
                      confirmLabel: "Disable Lock",
                      run: handleRemovePin,
                    })
                  }
                >
                  <span>Remove PIN</span>
                </Button>
              )}
              <Button variant="primary" size="sm" className="flex-1" onClick={handleSavePin}>
                <span>{settings.pinHash ? "Update PIN" : "Enable PIN"}</span>
              </Button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
            <div className="min-w-0">
              <p className="text-sm font-medium text-foreground">Biometric Unlock</p>
              <p className="text-xs text-muted">
                {!settings.pinHash
                  ? "Set a 4 or 6 digit PIN above first"
                  : biometricStatus.available
                    ? "Use device fingerprint, face, or screen lock"
                    : biometricStatus.reason ?? "Biometric sensor unavailable"}
              </p>
            </div>
            <Switch.Root
              checked={Boolean(settings.biometricCredentialId)}
              disabled={!settings.pinHash || !biometricStatus.available}
              onCheckedChange={handleToggleBiometric}
              className="relative h-7 w-12 shrink-0 rounded-full border border-border bg-surface-highest disabled:opacity-40 data-[state=checked]:border-primary data-[state=checked]:bg-primary cursor-pointer"
            >
              <Switch.Thumb className="block size-5 translate-x-1 rounded-full bg-foreground transition-transform duration-150 data-[state=checked]:translate-x-6 data-[state=checked]:bg-on-primary" />
            </Switch.Root>
          </div>

          <div className="space-y-2 border-t border-border pt-3">
            <span className="block text-xs font-semibold uppercase tracking-wider text-muted">
              Auto-Lock When Backgrounded
            </span>
            <div className="grid grid-cols-4 gap-2">
              {[
                { mins: 0, label: "Now" },
                { mins: 1, label: "1 min" },
                { mins: 5, label: "5 min" },
                { mins: -1, label: "Never" },
              ].map((opt) => (
                <button
                  key={opt.mins}
                  type="button"
                  onClick={() => updateSettings({ autoLockMinutes: opt.mins })}
                  className={cn(
                    "rounded-2xl border py-2 text-xs font-semibold cursor-pointer",
                    (settings.autoLockMinutes ?? 5) === opt.mins
                      ? "border-primary bg-primary/15 text-primary"
                      : "border-border bg-surface-high text-muted"
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </Sheet>

      {/* Receipt OCR Sheet */}
      <Sheet
        open={ocrSheetOpen}
        onOpenChange={setOcrSheetOpen}
        title="Receipt OCR & AI Vision"
      >
        <div className="space-y-4">
          <div className="space-y-2">
            {(
              [
                {
                  id: "offline",
                  title: "On-Device Offline (Tesseract.js)",
                  desc: "100% private & free, no API key required",
                },
                {
                  id: "gemini",
                  title: "Gemini Vision + Offline Fallback",
                  desc: "Higher accuracy on Indonesian receipts using your API key",
                },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setOcrEngineDraft(opt.id)}
                className={cn(
                  "w-full rounded-2xl border p-3 text-left cursor-pointer",
                  ocrEngineDraft === opt.id
                    ? "border-primary bg-primary/10"
                    : "border-border bg-surface-high"
                )}
              >
                <p className="text-sm font-semibold text-foreground">{opt.title}</p>
                <p className="text-xs text-muted">{opt.desc}</p>
              </button>
            ))}
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold uppercase tracking-wider text-muted">
              Optional Gemini API Key
            </label>
            <input
              type="password"
              value={geminiKeyDraft}
              onChange={(e) => setGeminiKeyDraft(e.target.value)}
              placeholder="AIza..."
              className="w-full rounded-2xl border border-border bg-surface-high px-3.5 py-2.5 text-sm outline-none"
            />
            <p className="text-[11px] text-muted text-pretty">
              Calls Google&apos;s official API (generativelanguage.googleapis.com) directly using your own Google AI Studio key—never routed through third-party proxies. Stored locally on your device only.
            </p>
          </div>

          <Button variant="primary" className="w-full" onClick={handleSaveOcr}>
            <span>Save OCR Preferences</span>
          </Button>

          <div className="rounded-2xl border border-border bg-surface-high p-3 text-[11px] leading-relaxed text-muted">
            <p className="font-semibold text-foreground">
              Share Directly from M-Banking &amp; E-Wallets
            </p>
            <p className="mt-1">
              After paying in BRImo, BNI/wondr, BSI/BYOND, SeaBank, BCA, Mandiri,
              DANA, GoPay, or Gallery, tap <strong className="text-foreground">Share</strong>{" "}
              and select <strong className="text-foreground">Alokasi</strong> to auto-fill
              amount, wallet, merchant, date, and bucket in Quick Log.
            </p>
          </div>
        </div>
      </Sheet>

      {/* FX Exchange Rates Sheet */}
      <Sheet
        open={fxSheetOpen}
        onOpenChange={setFxSheetOpen}
        title="Travel FX Rates (to IDR)"
        description={
          settings.fxUpdatedAt
            ? `Last updated ${new Date(settings.fxUpdatedAt).toLocaleString("en-GB", {
                day: "numeric",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              })}`
            : "Live rates work offline once synced"
        }
      >
        <div className="space-y-3">
          <FxTrendChart
            currentRates={{ ...DEFAULT_FX_RATES, ...(settings.fxRates ?? {}) }}
            language={settings.language}
          />

          <Button
            variant="tonal"
            size="sm"
            className="w-full"
            disabled={fxFetching}
            onClick={handleFetchLiveFx}
          >
            <Icon
              name={fxFetching ? "sync" : "currency_exchange"}
              size={16}
              className={fxFetching ? "animate-spin" : undefined}
            />
            <span>
              {fxFetching
                ? "Fetching live rates..."
                : t(settings.language, "settings.fxRefreshNow")}
            </span>
          </Button>

          <div className="flex items-center justify-between rounded-2xl border border-border bg-surface-high px-3.5 py-2.5">
            <div>
              <p className="text-xs font-semibold text-foreground">
                {t(settings.language, "settings.fxAutoRefresh")}
              </p>
              <p className="text-[11px] text-muted">
                {t(settings.language, "settings.fxAutoRefreshDesc")}
              </p>
            </div>
            <Switch.Root
              checked={settings.fxAutoRefresh ?? false}
              onCheckedChange={(checked) => updateSettings({ fxAutoRefresh: checked })}
              className="relative h-7 w-12 shrink-0 rounded-full border border-border bg-surface-highest data-[state=checked]:border-primary data-[state=checked]:bg-primary cursor-pointer"
            >
              <Switch.Thumb className="block size-5 translate-x-1 rounded-full bg-foreground transition-transform duration-150 data-[state=checked]:translate-x-6 data-[state=checked]:bg-on-primary" />
            </Switch.Root>
          </div>

          {Object.keys(DEFAULT_FX_RATES).map((code) => (
            <div
              key={code}
              className="flex items-center justify-between rounded-2xl border border-border bg-surface-high px-3.5 py-2"
            >
              <span className="text-sm font-semibold text-foreground">1 {code} =</span>
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-muted">Rp</span>
                <input
                  type="number"
                  value={fxDraft[code] ?? ""}
                  onChange={(e) =>
                    setFxDraft((prev) => ({ ...prev, [code]: e.target.value }))
                  }
                  className="w-24 rounded-xl border border-border bg-surface px-2.5 py-1 text-right text-sm font-semibold tabular-nums outline-none"
                />
              </div>
            </div>
          ))}

          <div className="flex gap-2 pt-2">
            <Button
              variant="tonal"
              onClick={() => {
                const next: Record<string, string> = {};
                for (const [k, v] of Object.entries(DEFAULT_FX_RATES)) {
                  next[k] = String(v);
                }
                setFxDraft(next);
              }}
            >
              <span>Defaults</span>
            </Button>
            <Button variant="primary" className="flex-1" onClick={handleSaveFx}>
              <span>Save Rates</span>
            </Button>
          </div>
        </div>
      </Sheet>

      {/* Cloud Sync Sheet (GitHub Gist + Supabase) */}
      <Sheet
        open={syncSheetOpen}
        onOpenChange={setSyncSheetOpen}
        title="Cloud Sync"
        description="Sync across your phone and laptop with a Secret GitHub Gist or Supabase"
      >
        <Tabs.Root
          value={syncProviderTab}
          onValueChange={(v) => setSyncProviderTab(v as "gist" | "supabase")}
          className="space-y-4"
        >
          <Tabs.List className="grid grid-cols-2 gap-1 rounded-2xl border border-border bg-surface-high p-1">
            <Tabs.Trigger
              value="gist"
              className="rounded-xl py-2 text-xs font-semibold text-muted transition-colors data-[state=active]:bg-surface data-[state=active]:text-foreground cursor-pointer"
            >
              GitHub Gist
            </Tabs.Trigger>
            <Tabs.Trigger
              value="supabase"
              className="rounded-xl py-2 text-xs font-semibold text-muted transition-colors data-[state=active]:bg-surface data-[state=active]:text-foreground cursor-pointer"
            >
              Supabase
            </Tabs.Trigger>
          </Tabs.List>

          {/* GitHub Gist Tab */}
          <Tabs.Content value="gist" className="space-y-4 outline-none">
            {settings.githubGistToken ? (
              <div className="space-y-3">
                <Card tone="high" className="space-y-1 p-3.5 text-xs">
                  <p className="font-semibold text-primary">
                    Secret GitHub Gist Connected
                  </p>
                  <p className="text-sm font-medium text-foreground">
                    @{settings.githubUsername ?? "github"}
                  </p>
                  <p className="truncate text-muted">
                    {settings.githubGistId
                      ? `Gist ID: ${settings.githubGistId}`
                      : "Will create secret Gist on first Push"}
                  </p>
                  <p className="text-muted">
                    {settings.lastGistSyncedAt
                      ? `Last synced: ${new Date(settings.lastGistSyncedAt).toLocaleString()}`
                      : "Not synced yet"}
                  </p>
                </Card>

                <div className="flex items-center justify-between rounded-2xl border border-border bg-surface-high px-3.5 py-2.5">
                  <div>
                    <p className="text-xs font-semibold text-foreground">
                      Auto-Sync in Background
                    </p>
                    <p className="text-[11px] text-muted">
                      Auto-push after Quick-Add &amp; when leaving app
                    </p>
                  </div>
                  <Switch.Root
                    checked={settings.autoSyncGist ?? true}
                    onCheckedChange={(checked) =>
                      updateSettings({ autoSyncGist: checked })
                    }
                    className="relative h-7 w-12 shrink-0 rounded-full border border-border bg-surface-highest data-[state=checked]:border-primary data-[state=checked]:bg-primary cursor-pointer"
                  >
                    <Switch.Thumb className="block size-5 translate-x-1 rounded-full bg-foreground transition-transform duration-150 data-[state=checked]:translate-x-6 data-[state=checked]:bg-on-primary" />
                  </Switch.Root>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <Button
                    variant="primary"
                    disabled={syncBusy}
                    onClick={handlePushGist}
                  >
                    <Icon name="cloud_upload" size={16} />
                    <span>Push to Gist</span>
                  </Button>
                  <Button
                    variant="tonal"
                    disabled={syncBusy || !settings.githubGistId}
                    onClick={handlePullGist}
                  >
                    <Icon name="cloud_download" size={16} />
                    <span>Pull from Gist</span>
                  </Button>
                </div>

                {settings.githubGistId && (
                  <a
                    href={`https://gist.github.com/${settings.githubGistId}/revisions`}
                    target="_blank"
                    rel="noreferrer"
                    className="flex h-9 w-full items-center justify-center gap-1.5 rounded-full border border-border text-xs font-medium text-foreground hover:bg-surface-high"
                  >
                    <Icon name="history" size={15} />
                    <span>Open Gist Revision History</span>
                  </a>
                )}

                <Button
                  variant="danger"
                  size="sm"
                  className="w-full"
                  onClick={() =>
                    setConfirmAction({
                      title: "Disconnect GitHub Gist?",
                      description:
                        "Local data stays untouched, and background cloud sync will pause until reconnected.",
                      confirmLabel: "Disconnect",
                      run: handleDisconnectGist,
                    })
                  }
                >
                  <span>Disconnect Gist</span>
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                <Card tone="high" className="space-y-1.5 p-3.5 text-xs text-muted">
                  <p className="font-semibold text-foreground">
                    Free forever & never pauses
                  </p>
                  <p>
                    1. Open GitHub Settings -&gt; Developer settings -&gt; Personal access tokens -&gt; Tokens (classic).
                  </p>
                  <p>
                    2. Generate a new token with ONLY the <strong className="text-foreground">gist</strong> scope checked.
                  </p>
                  <p>
                    3. Paste it below. Alokasi stores data in a private secret Gist.
                  </p>
                </Card>

                <input
                  type="password"
                  value={gistTokenDraft}
                  onChange={(e) => setGistTokenDraft(e.target.value)}
                  placeholder="ghp_... (GitHub Token with gist scope)"
                  className="w-full rounded-2xl border border-border bg-surface-high px-3.5 py-2.5 text-xs outline-none focus:border-primary"
                />

                <button
                  type="button"
                  onClick={() => setShowAdvancedGist((v) => !v)}
                  className="text-xs font-medium text-muted hover:text-foreground cursor-pointer"
                >
                  {showAdvancedGist ? "Hide optional Gist ID" : "Have an existing Gist ID? (optional)"}
                </button>

                {showAdvancedGist && (
                  <input
                    type="text"
                    value={gistIdDraft}
                    onChange={(e) => setGistIdDraft(e.target.value)}
                    placeholder="Optional Gist ID (auto-detected if blank)"
                    className="w-full rounded-2xl border border-border bg-surface-high px-3.5 py-2 text-xs outline-none"
                  />
                )}

                <Button
                  variant="primary"
                  className="w-full"
                  disabled={syncBusy}
                  onClick={handleConnectGist}
                >
                  <Icon name="link" size={16} />
                  <span>{syncBusy ? "Verifying..." : "Connect GitHub Gist"}</span>
                </Button>
              </div>
            )}
          </Tabs.Content>

          {/* Supabase Tab */}
          <Tabs.Content value="supabase" className="space-y-4 outline-none">
            {settings.supabaseAccessToken && settings.supabaseUserId ? (
              <div className="space-y-3">
                <Card tone="high" className="space-y-1 p-3.5 text-xs">
                  <p className="font-semibold text-primary">Connected Account</p>
                  <p className="text-sm font-medium text-foreground">
                    {settings.supabaseEmail}
                  </p>
                  <p className="text-muted">
                    {settings.lastSyncedAt
                      ? `Last synced: ${new Date(settings.lastSyncedAt).toLocaleString()}`
                      : "Not synced yet"}
                  </p>
                </Card>

                <div className="grid grid-cols-2 gap-2">
                  <Button
                    variant="primary"
                    disabled={syncBusy}
                    onClick={handlePushCloud}
                  >
                    <Icon name="cloud_upload" size={16} />
                    <span>Push to Cloud</span>
                  </Button>
                  <Button
                    variant="tonal"
                    disabled={syncBusy}
                    onClick={handlePullCloud}
                  >
                    <Icon name="cloud_download" size={16} />
                    <span>Pull from Cloud</span>
                  </Button>
                </div>

                <Button
                  variant="danger"
                  size="sm"
                  className="w-full"
                  onClick={() =>
                    setConfirmAction({
                      title: "Sign Out of Supabase?",
                      description:
                        "Your local transactions stay on your phone; cloud push/pull will stop until you sign back in.",
                      confirmLabel: "Sign Out",
                      run: handleSignOutCloud,
                    })
                  }
                >
                  <span>Sign Out</span>
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                <input
                  type="url"
                  value={sbUrlDraft}
                  onChange={(e) => setSbUrlDraft(e.target.value)}
                  placeholder="Supabase Project URL (https://xxx.supabase.co)"
                  className="w-full rounded-2xl border border-border bg-surface-high px-3.5 py-2 text-xs outline-none"
                />
                <input
                  type="password"
                  value={sbKeyDraft}
                  onChange={(e) => setSbKeyDraft(e.target.value)}
                  placeholder="Supabase Anon Public Key"
                  className="w-full rounded-2xl border border-border bg-surface-high px-3.5 py-2 text-xs outline-none"
                />
                <input
                  type="email"
                  value={sbEmailDraft}
                  onChange={(e) => setSbEmailDraft(e.target.value)}
                  placeholder="Email"
                  className="w-full rounded-2xl border border-border bg-surface-high px-3.5 py-2 text-xs outline-none"
                />
                <input
                  type="password"
                  value={sbPasswordDraft}
                  onChange={(e) => setSbPasswordDraft(e.target.value)}
                  placeholder="Password"
                  className="w-full rounded-2xl border border-border bg-surface-high px-3.5 py-2 text-xs outline-none"
                />
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    variant="primary"
                    disabled={syncBusy}
                    onClick={() => handleSupabaseAuth("signin")}
                  >
                    <span>Sign In</span>
                  </Button>
                  <Button
                    variant="tonal"
                    disabled={syncBusy}
                    onClick={() => handleSupabaseAuth("signup")}
                  >
                    <span>Sign Up</span>
                  </Button>
                </div>
              </div>
            )}

            <div className="border-t border-border pt-3">
              <Button
                variant="outline"
                size="sm"
                className="w-full"
                onClick={async () => {
                  await navigator.clipboard?.writeText(SUPABASE_SCHEMA_SQL);
                  onNotify("Supabase SQL schema copied");
                }}
              >
                <Icon name="content_copy" size={15} />
                <span>Copy Supabase SQL Setup</span>
              </Button>
            </div>
          </Tabs.Content>
        </Tabs.Root>
      </Sheet>

      {/* Merchant Auto-Rules Sheet */}
      <Sheet
        open={rulesSheetOpen}
        onOpenChange={setRulesSheetOpen}
        title="Merchant Auto-Rules"
      >
        <div className="space-y-4">
          <p className="text-xs text-muted">
            Alokasi learns from your notes (e.g. &quot;kopi kenangan&quot;) and auto-selects the matching bucket and wallet while you type in Quick-Add.
          </p>

          <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
            {merchantRules.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border p-4 text-center text-xs text-muted">
                No auto-rules yet. Log an expense with a note in Quick-Add or add one below.
              </div>
            ) : (
              merchantRules.map((rule) => {
                const bucketName =
                  activeBuckets.find((b) => b.id === rule.bucketId)?.name ??
                  rule.bucketId;
                const walletName = rule.walletId
                  ? wallets.find((w) => w.id === rule.walletId)?.name
                  : undefined;

                return (
                  <div
                    key={rule.id}
                    className="flex items-center justify-between rounded-2xl border border-border bg-surface-high px-3.5 py-2.5"
                  >
                    <div className="min-w-0 pr-2">
                      <p className="truncate text-sm font-medium text-foreground">
                        {rule.keyword}
                      </p>
                      <p className="truncate text-xs text-muted tabular-nums">
                        {bucketName}
                        {walletName ? ` · ${walletName}` : ""}
                        {` · ${rule.hitCount}x`}
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label={`Delete rule ${rule.keyword}`}
                      onClick={() =>
                        setConfirmAction({
                          title: `Delete Rule "${rule.keyword}"?`,
                          description:
                            "Quick Log will stop auto-selecting bucket & wallet for this merchant.",
                          confirmLabel: "Delete Rule",
                          run: async () => {
                            await deleteMerchantRule(rule.id);
                            onNotify(`Removed rule "${rule.keyword}"`);
                          },
                        })
                      }
                      className="text-muted hover:text-danger cursor-pointer"
                    >
                      <Icon name="delete" size={18} />
                    </button>
                  </div>
                );
              })
            )}
          </div>

          <div className="space-y-2.5 border-t border-border pt-3">
            <p className="text-xs font-semibold uppercase text-muted">Add Rule</p>
            <input
              type="text"
              value={ruleKeywordDraft}
              onChange={(e) => setRuleKeywordDraft(e.target.value)}
              placeholder='Merchant keyword (e.g. "kopi kenangan")'
              className="w-full rounded-2xl border border-border bg-surface-high px-3.5 py-2 text-sm outline-none"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={ruleBucketDraft}
                onChange={(e) => setRuleBucketDraft(e.target.value)}
                className="rounded-2xl border border-border bg-surface-high px-3 py-2 text-xs text-foreground outline-none"
              >
                {activeBuckets.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
              <select
                value={ruleWalletDraft}
                onChange={(e) => setRuleWalletDraft(e.target.value)}
                className="rounded-2xl border border-border bg-surface-high px-3 py-2 text-xs text-foreground outline-none"
              >
                <option value="">Any wallet</option>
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
              onClick={async () => {
                const kw = ruleKeywordDraft.trim().toLowerCase();
                if (kw.length < 2) {
                  onNotify("Enter at least 2 characters");
                  return;
                }
                const targetBucketId =
                  ruleBucketDraft || activeBuckets[0]?.id || "b_needs";
                await upsertMerchantRule({
                  keyword: kw,
                  bucketId: targetBucketId,
                  walletId: ruleWalletDraft || undefined,
                });
                setRuleKeywordDraft("");
                onNotify(`Saved rule "${kw}"`);
              }}
            >
              <span>Save Auto-Rule</span>
            </Button>
          </div>
        </div>
      </Sheet>

      <ConfirmDialog
        open={Boolean(confirmAction)}
        onOpenChange={(o) => {
          if (!o) setConfirmAction(null);
        }}
        title={confirmAction?.title ?? ""}
        description={confirmAction?.description ?? ""}
        confirmLabel={confirmAction?.confirmLabel ?? "Confirm"}
        tone="danger"
        onConfirm={async () => {
          await confirmAction?.run();
        }}
      />

      {/* Home-Screen Widget Guide Sheet */}
      <Sheet
        open={widgetGuideOpen}
        onOpenChange={setWidgetGuideOpen}
        title="Home-Screen Quick Add"
        description="Launch Quick Log in 1 tap from your Android home screen"
      >
        <div className="space-y-4">
          <div className="flex items-center gap-3 rounded-2xl border border-border bg-canvas p-3.5">
            <span className="rounded-xl bg-primary px-3 py-2 text-xs font-bold text-on-primary">
              + Rp
            </span>
            <div>
              <p className="text-sm font-semibold text-foreground">Quick Add</p>
              <p className="text-[11px] text-muted">Tap to log Rp</p>
            </div>
          </div>

          <ol className="space-y-2.5 text-xs text-muted">
            <li className="rounded-2xl border border-border bg-surface-high p-3">
              <span className="font-semibold text-foreground">1. Home-Screen Widget:</span>{" "}
              Long-press an empty space on your home screen, open{" "}
              <strong className="text-foreground">Widgets</strong>, find{" "}
              <strong className="text-foreground">Alokasi Quick Add</strong>, and drag it onto your screen.
            </li>
            <li className="rounded-2xl border border-border bg-surface-high p-3">
              <span className="font-semibold text-foreground">2. App Icon Shortcut:</span>{" "}
              Long-press the Alokasi app icon anywhere and tap{" "}
              <strong className="text-foreground">Quick Add</strong> (or drag it out as a standalone icon).
            </li>
          </ol>
        </div>
      </Sheet>
    </div>
  );
}
