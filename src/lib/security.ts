import { Capacitor } from "@capacitor/core";
import { NativeBiometric } from "@capgo/capacitor-native-biometric";

export const NATIVE_BIOMETRIC_TOKEN = "capacitor-native-biometric";

function isNativeCapacitor(): boolean {
  try {
    return typeof window !== "undefined" && Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function toBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(str: string): Uint8Array<ArrayBuffer> {
  const base64 = str.replace(/-/g, "+").replace(/_/g, "/");
  const pad = base64.length % 4 === 0 ? "" : "=".repeat(4 - (base64.length % 4));
  const binary = atob(base64 + pad);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function fallbackDigest(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0)
    .toString(16)
    .padStart(8, "0")}`;
}

export function generateSalt(): string {
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return toHex(bytes);
  }
  return `${Date.now().toString(16)}${Math.random().toString(16).slice(2, 14)}`;
}

export async function hashPin(pin: string, salt: string): Promise<string> {
  const payload = `alokasi:v1:${salt}:${pin}`;
  if (
    typeof crypto !== "undefined" &&
    crypto.subtle &&
    typeof TextEncoder !== "undefined"
  ) {
    const data = new TextEncoder().encode(payload);
    const digest = await crypto.subtle.digest("SHA-256", data);
    return toHex(new Uint8Array(digest));
  }
  return fallbackDigest(payload);
}

export async function verifyPin(
  pin: string,
  salt: string,
  expectedHash: string
): Promise<boolean> {
  if (!pin || !salt || !expectedHash) return false;
  const computed = await hashPin(pin, salt);
  return computed === expectedHash;
}

export interface BiometricStatus {
  available: boolean;
  reason?: string;
}

export async function getBiometricStatus(): Promise<BiometricStatus> {
  if (isNativeCapacitor()) {
    try {
      const res = await NativeBiometric.isAvailable({ useFallback: true });
      if (res.isAvailable) {
        return { available: true };
      }
      return {
        available: false,
        reason: "Enroll a fingerprint or screen lock in Android Settings",
      };
    } catch (err) {
      return {
        available: false,
        reason:
          err instanceof Error
            ? err.message
            : "Biometric sensor unavailable on this device",
      };
    }
  }

  if (
    typeof window === "undefined" ||
    typeof window.PublicKeyCredential === "undefined" ||
    typeof window.PublicKeyCredential
      .isUserVerifyingPlatformAuthenticatorAvailable !== "function"
  ) {
    return {
      available: false,
      reason: "Platform biometrics not supported in this browser",
    };
  }
  try {
    const ok =
      await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    return ok
      ? { available: true }
      : { available: false, reason: "No platform authenticator configured" };
  } catch {
    return { available: false, reason: "Biometric check unavailable" };
  }
}

export async function isPlatformBiometricAvailable(): Promise<boolean> {
  const status = await getBiometricStatus();
  return status.available;
}

export async function registerBiometricCredential(): Promise<string> {
  if (isNativeCapacitor()) {
    await NativeBiometric.verifyIdentity({
      reason: "Enable biometric unlock for Alokasi",
      title: "Enable Biometric Unlock",
      subtitle: "Confirm your fingerprint, face, or screen lock",
      negativeButtonText: "Cancel",
      useFallback: true,
      maxAttempts: 3,
    });
    return NATIVE_BIOMETRIC_TOKEN;
  }

  if (typeof navigator === "undefined" || !navigator.credentials) {
    throw new Error("Biometric credentials are not supported in this browser");
  }
  const challenge = new Uint8Array(new ArrayBuffer(32));
  crypto.getRandomValues(challenge);
  const userId = new Uint8Array(new ArrayBuffer(16));
  crypto.getRandomValues(userId);

  const credential = (await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: { name: "Alokasi" },
      user: {
        id: userId,
        name: "alokasi-local-user",
        displayName: "Alokasi Owner",
      },
      pubKeyCredParams: [
        { type: "public-key", alg: -7 },
        { type: "public-key", alg: -257 },
      ],
      authenticatorSelection: {
        authenticatorAttachment: "platform",
        userVerification: "required",
      },
      timeout: 60_000,
    },
  })) as PublicKeyCredential | null;

  if (!credential) {
    throw new Error("Biometric registration was cancelled");
  }
  return toBase64Url(credential.rawId);
}

export async function authenticateBiometricCredential(
  credentialId: string
): Promise<boolean> {
  if (isNativeCapacitor() || credentialId === NATIVE_BIOMETRIC_TOKEN) {
    try {
      await NativeBiometric.verifyIdentity({
        reason: "Unlock Alokasi",
        title: "Unlock Alokasi",
        subtitle: "Verify with fingerprint, face, or screen lock",
        negativeButtonText: "Use PIN",
        useFallback: true,
        maxAttempts: 3,
      });
      return true;
    } catch {
      return false;
    }
  }

  if (typeof navigator === "undefined" || !navigator.credentials || !credentialId) {
    return false;
  }
  const challenge = new Uint8Array(new ArrayBuffer(32));
  crypto.getRandomValues(challenge);

  try {
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        allowCredentials: [
          {
            type: "public-key",
            id: fromBase64Url(credentialId),
          },
        ],
        userVerification: "required",
        timeout: 60_000,
      },
    });
    return Boolean(assertion);
  } catch {
    return false;
  }
}
