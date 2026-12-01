import { Capacitor } from "@capacitor/core";
import { SpeechRecognition } from "@capacitor-community/speech-recognition";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface WebSpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type WebSpeechRecognitionCtor = new () => WebSpeechRecognitionLike;

function getWebSpeechCtor(): WebSpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: WebSpeechRecognitionCtor;
    webkitSpeechRecognition?: WebSpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function isNativeCapacitor(): boolean {
  try {
    return typeof window !== "undefined" && Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export async function isVoiceInputAvailable(): Promise<boolean> {
  if (isNativeCapacitor()) {
    try {
      const { available } = await SpeechRecognition.available();
      return Boolean(available);
    } catch {
      return false;
    }
  }
  return Boolean(getWebSpeechCtor());
}

export async function captureVoiceTranscript(language = "id-ID"): Promise<string> {
  if (isNativeCapacitor()) {
    const { available } = await SpeechRecognition.available();
    if (!available) {
      throw new Error("Speech recognition is not available on this device");
    }

    let perms = await SpeechRecognition.checkPermissions();
    if (perms.speechRecognition !== "granted") {
      perms = await SpeechRecognition.requestPermissions();
    }
    if (perms.speechRecognition !== "granted") {
      throw new Error("Microphone permission was denied");
    }

    const result = await SpeechRecognition.start({
      language,
      maxResults: 1,
      prompt: "Speak expense (e.g. makan 25rb gopay)",
      partialResults: false,
      popup: true,
    });
    return result.matches?.[0]?.trim() ?? "";
  }

  const Ctor = getWebSpeechCtor();
  if (!Ctor) {
    throw new Error("Voice input is not supported in this browser");
  }

  return new Promise<string>((resolve) => {
    const recognition = new Ctor();
    let transcript = "";
    recognition.lang = language;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      transcript = event.results?.[0]?.[0]?.transcript?.trim() ?? "";
    };
    recognition.onerror = () => resolve("");
    recognition.onend = () => resolve(transcript);
    recognition.start();
  });
}
