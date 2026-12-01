import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { authenticateBiometricCredential, verifyPin } from "@/lib/security";
import { cn } from "@/lib/utils";

interface LockScreenProps {
  pinHash: string;
  pinSalt: string;
  biometricCredentialId?: string | null;
  onUnlock: () => void;
}

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "bio", "0", "back"] as const;

export function LockScreen({
  pinHash,
  pinSalt,
  biometricCredentialId,
  onUnlock,
}: LockScreenProps) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const attemptVerify = async (candidate: string) => {
    setChecking(true);
    try {
      const ok = await verifyPin(candidate, pinSalt, pinHash);
      if (ok) {
        setPin("");
        setError(null);
        onUnlock();
      } else {
        setError("Incorrect PIN");
        setPin("");
      }
    } finally {
      setChecking(false);
    }
  };

  const handleBiometric = async () => {
    if (!biometricCredentialId) return;
    setError(null);
    const ok = await authenticateBiometricCredential(biometricCredentialId);
    if (ok) {
      onUnlock();
    } else {
      setError("Biometric check cancelled or failed");
    }
  };

  useEffect(() => {
    if (biometricCredentialId) {
      handleBiometric();
    }
    // Attempt biometric prompt once on lock screen mount if enrolled
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleDigit = async (digit: string) => {
    if (checking || pin.length >= 6) return;
    const next = `${pin}${digit}`;
    setPin(next);
    setError(null);

    if (next.length === 4 || next.length === 6) {
      const ok = await verifyPin(next, pinSalt, pinHash);
      if (ok) {
        setPin("");
        onUnlock();
      } else if (next.length === 6) {
        setError("Incorrect PIN");
        setPin("");
      }
    }
  };

  return (
    <div className="safe-top-pad fixed inset-0 z-50 mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-between bg-canvas px-6 pb-[max(2rem,env(safe-area-inset-bottom))] text-foreground">
      <div className="flex flex-col items-center pt-8 text-center">
        <div className="flex size-14 items-center justify-center rounded-3xl bg-primary/15 text-primary">
          <Icon name="lock" size={28} filled />
        </div>
        <h1 className="mt-4 text-lg font-bold tracking-tight">Alokasi Locked</h1>
        <p className="mt-1 text-xs text-muted">
          Enter your 4 or 6 digit PIN to continue
        </p>

        {/* PIN Dots */}
        <div className="mt-7 flex items-center gap-3">
          {Array.from({ length: 6 }).map((_, idx) => {
            const filled = idx < pin.length;
            return (
              <span
                key={idx}
                className={cn(
                  "size-3 rounded-full border transition-colors duration-150",
                  filled
                    ? "border-primary bg-primary"
                    : "border-border bg-surface-high"
                )}
              />
            );
          })}
        </div>

        <p className="mt-3 min-h-[18px] text-xs font-medium text-danger">
          {error ?? ""}
        </p>
      </div>

      {/* Keypad */}
      <div className="w-full max-w-[280px] space-y-4">
        <div className="grid grid-cols-3 gap-3">
          {KEYS.map((key) => {
            if (key === "bio") {
              return (
                <button
                  key={key}
                  type="button"
                  disabled={!biometricCredentialId}
                  onClick={handleBiometric}
                  aria-label="Unlock with biometrics"
                  className={cn(
                    "flex h-16 items-center justify-center rounded-full border border-border bg-surface text-primary transition-transform duration-100 active:scale-95",
                    biometricCredentialId ? "cursor-pointer" : "opacity-0 pointer-events-none"
                  )}
                >
                  <Icon name="fingerprint" size={26} />
                </button>
              );
            }
            if (key === "back") {
              return (
                <button
                  key={key}
                  type="button"
                  aria-label="Backspace"
                  onClick={() => setPin((prev) => prev.slice(0, -1))}
                  className="flex h-16 items-center justify-center rounded-full border border-border bg-surface text-muted transition-transform duration-100 active:scale-95 cursor-pointer"
                >
                  <Icon name="backspace" size={22} />
                </button>
              );
            }
            return (
              <button
                key={key}
                type="button"
                onClick={() => handleDigit(key)}
                className="flex h-16 items-center justify-center rounded-full border border-border bg-surface text-xl font-semibold text-foreground tabular-nums transition-transform duration-100 hover:bg-surface-high active:scale-95 cursor-pointer"
              >
                {key}
              </button>
            );
          })}
        </div>

        {pin.length >= 4 && pin.length < 6 && (
          <button
            type="button"
            onClick={() => attemptVerify(pin)}
            className="w-full rounded-full bg-primary py-3 text-sm font-semibold text-on-primary cursor-pointer"
          >
            Unlock
          </button>
        )}
      </div>
    </div>
  );
}
