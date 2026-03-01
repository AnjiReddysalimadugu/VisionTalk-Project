import React, { useState, useRef, useEffect } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Sun, Moon, Copy, Download, Trash2, Volume2, VolumeX, Mic, MicOff, ChevronDown } from "lucide-react";
import { exportTxt, exportPdf, exportDocx, exportJson, Message as ExportMessage } from "../utils/exporters";
import { useConversationSettings } from "../contexts/ConversationSettingsContext";
import { detectLanguageMatch, getFallbackMessage } from "../utils/languageDetection";
import "./VisionTalkPage.css";

type Mode = "Custom" | "Describe" | "OCR" | "Safety" | "Summary";
type Theme = "light" | "dark";

interface Message {
  id: string;
  role: "system" | "user" | "bot";
  content: string;
  timestamp: Date;
}

interface Language {
  code: string;
  name: string;
}

const LANGUAGES: Language[] = [
  { code: "en-US", name: "English (US)" },
  { code: "en-GB", name: "English (UK)" },
  { code: "es-ES", name: "Spanish (Spain)" },
  { code: "es-MX", name: "Spanish (Mexico)" },
  { code: "fr-FR", name: "French" },
  { code: "de-DE", name: "German" },
  { code: "it-IT", name: "Italian" },
  { code: "pt-BR", name: "Portuguese (Brazil)" },
  { code: "pt-PT", name: "Portuguese (Portugal)" },
  { code: "ru-RU", name: "Russian" },
  { code: "ja-JP", name: "Japanese" },
  { code: "ko-KR", name: "Korean" },
  { code: "zh-CN", name: "Chinese (Simplified)" },
  { code: "zh-TW", name: "Chinese (Traditional)" },
  { code: "ar-SA", name: "Arabic" },
  { code: "hi-IN", name: "Hindi" },
  { code: "te-IN", name: "Telugu" },
  { code: "ta-IN", name: "Tamil" },
  { code: "bn-IN", name: "Bengali" },
  { code: "mr-IN", name: "Marathi" },
  { code: "gu-IN", name: "Gujarati" },
  { code: "kn-IN", name: "Kannada" },
  { code: "ml-IN", name: "Malayalam" },
  { code: "th-TH", name: "Thai" },
  { code: "vi-VN", name: "Vietnamese" },
  { code: "nl-NL", name: "Dutch" },
  { code: "pl-PL", name: "Polish" },
  { code: "tr-TR", name: "Turkish" },
];

export default function VisionTalkPage() {
  // Use conversation settings context as single source of truth
  const { settings, updateOutputLanguage, updateMode } = useConversationSettings();
  const outputLang = settings.outputLanguage;
  const mode = settings.mode;
  const conversationId = settings.conversationId;

  const [image, setImage] = useState<string>("");
  const [fileName, setFileName] = useState<string>("");
  const [messages, setMessages] = useState<Message[]>([
    {
      id: "0",
      role: "system",
      content: "Hello! I'm VisionTalk, a helpful assistant for visually impaired users. Upload a photo and ask me any questions about it.",
      timestamp: new Date()
    }
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [retryAttempt, setRetryAttempt] = useState(false); // Track if we're retrying
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = localStorage.getItem("visiontalk-theme");
    return (saved === "dark" || saved === "light") ? saved : "light";
  });
  const [autoRead, setAutoRead] = useState(() => {
    const saved = localStorage.getItem("visiontalk-autoRead");
    return saved === "true";
  });
  const [ttsLang, setTtsLang] = useState<string>(() => {
    const saved = localStorage.getItem("visiontalk-ttsLang");
    return saved || "en-US";
  });
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [sttLang, setSttLang] = useState<string>(() => {
    const saved = localStorage.getItem("visiontalk-sttLang");
    return saved || "en-US";
  });
  const [showDownloadModal, setShowDownloadModal] = useState(false);
  const [showDownloadDropdown, setShowDownloadDropdown] = useState(false);
  const [downloadFileName, setDownloadFileName] = useState("");
  const [downloadLang, setDownloadLang] = useState<string>(() => {
    const saved = localStorage.getItem("visiontalk-outputLang");
    return saved || "en-US";
  });
  const [ttsRate, setTtsRate] = useState(() => {
    const saved = localStorage.getItem("visiontalk-ttsRate");
    return saved ? parseFloat(saved) : 1.0;
  });
  const [settingsChanged, setSettingsChanged] = useState(false);

  const chatEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<any>(null);
  const currentUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const prevOutputLangRef = useRef<string>(outputLang || "en-US");
  
  // Initialize prevOutputLangRef on mount to ensure it's set
  useEffect(() => {
    if (outputLang) {
      prevOutputLangRef.current = outputLang;
    }
  }, []);

  // Load available voices for speech synthesis
  useEffect(() => {
    const loadVoices = () => {
      const voices = window.speechSynthesis.getVoices();
      setAvailableVoices(voices);
    };

    // Load voices immediately (may be empty on first call)
    loadVoices();

    // Listen for voices changed event (some browsers load voices asynchronously)
    if (window.speechSynthesis.onvoiceschanged !== undefined) {
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }

    // Also try loading after a short delay (fallback for some browsers)
    const timeout = setTimeout(loadVoices, 100);

    return () => {
      clearTimeout(timeout);
      if (window.speechSynthesis.onvoiceschanged) {
        window.speechSynthesis.onvoiceschanged = null;
      }
    };
  }, []);

  // Apply theme
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("visiontalk-theme", theme);
  }, [theme]);

  // Sync TTS language with output language when output language changes
  useEffect(() => {
    if (!outputLang) return;
    
    const ttsCode = getTtsLangCode(outputLang);
    // Always sync TTS language with output language
    setTtsLang(ttsCode);
    setSettingsChanged(true);
    setTimeout(() => setSettingsChanged(false), 2000);
    
    // Regenerate last bot response if language changed and there's a bot message
    const prevLang = prevOutputLangRef.current;
    if (prevLang && prevLang !== outputLang) {
      const hasBotMessage = messages.some(m => m.role === "bot");
      const hasUserMessage = messages.some(m => m.role === "user");
      
      if (hasBotMessage && hasUserMessage && image && !loading) {
        // Regenerate last answer with new language
        // Will auto-speak if Auto Read is ON
        regenerateLastAnswer();
      }
    }
    
    // Update ref
    prevOutputLangRef.current = outputLang;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outputLang]);

  // Show feedback when settings change
  useEffect(() => {
    if (outputLang || ttsLang || ttsRate || autoRead) {
      setSettingsChanged(true);
      const timer = setTimeout(() => setSettingsChanged(false), 2000);
      return () => clearTimeout(timer);
    }
  }, [outputLang, ttsLang, ttsRate, autoRead]);

  // Persist settings
  useEffect(() => {
    localStorage.setItem("visiontalk-autoRead", String(autoRead));
  }, [autoRead]);

  useEffect(() => {
    localStorage.setItem("visiontalk-ttsLang", ttsLang);
  }, [ttsLang]);

  useEffect(() => {
    localStorage.setItem("visiontalk-sttLang", sttLang);
  }, [sttLang]);

  useEffect(() => {
    localStorage.setItem("visiontalk-ttsRate", String(ttsRate));
  }, [ttsRate]);

  // Sync downloadLang with outputLang from context
  useEffect(() => {
    setDownloadLang(outputLang);
  }, [outputLang]);

  // Auto-scroll to bottom when messages change
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Close download dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      const target = event.target as HTMLElement;
      if (showDownloadDropdown && !target.closest(".download-dropdown-wrapper")) {
        setShowDownloadDropdown(false);
      }
    }

    if (showDownloadDropdown) {
      document.addEventListener("mousedown", handleClickOutside);
      return () => document.removeEventListener("mousedown", handleClickOutside);
    }
  }, [showDownloadDropdown]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        recognitionRef.current.stop();
      }
      window.speechSynthesis.cancel();
    };
  }, []);

  async function handleImage(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => setImage(reader.result as string);
    reader.readAsDataURL(file);
  }

  // Strip markdown for speech
  function stripMarkdown(text: string): string {
    return text
      .replace(/\*\*(.*?)\*\*/g, "$1")
      .replace(/\*(.*?)\*/g, "$1")
      .replace(/`(.*?)`/g, "$1")
      .replace(/#{1,6}\s/g, "")
      .replace(/^\s*[-*+]\s/gm, "")
      .replace(/^\s*\d+\.\s/gm, "")
      .trim();
  }

  // Map output language to TTS language code
  function getTtsLangCode(langCode: string): string {
    // Extract base language code (e.g., "te-IN" -> "te", "en-US" -> "en")
    const baseLang = langCode.split("-")[0];
    
    // Map to full TTS language codes
    const langMap: Record<string, string> = {
      "te": "te-IN",
      "hi": "hi-IN",
      "en": "en-US",
      "es": "es-ES",
      "fr": "fr-FR",
      "de": "de-DE",
      "it": "it-IT",
      "pt": "pt-BR",
      "ru": "ru-RU",
      "ja": "ja-JP",
      "ko": "ko-KR",
      "zh": "zh-CN",
      "ar": "ar-SA",
      "ta": "ta-IN",
      "bn": "bn-IN",
      "mr": "mr-IN",
      "gu": "gu-IN",
      "kn": "kn-IN",
      "ml": "ml-IN",
      "th": "th-TH",
      "vi": "vi-VN",
      "nl": "nl-NL",
      "pl": "pl-PL",
      "tr": "tr-TR",
    };

    // If full code exists in map, use it; otherwise try base code
    return langMap[langCode] || langMap[baseLang] || langCode;
  }

  // Clean text for speech (strip markdown and normalize whitespace)
  function cleanForSpeech(text: string): string {
    return stripMarkdown(text)
      .replace(/\s+/g, " ")
      .trim();
  }

  // Get matching voice for language
  function getVoiceForLanguage(lang: string): SpeechSynthesisVoice | null {
    if (!availableVoices.length) {
      // If voices not loaded yet, return null (browser will use default)
      return null;
    }

    // Try to find exact match first
    let voice = availableVoices.find(v => v.lang === lang);
    
    // If no exact match, try to find by base language code (e.g., "en" for "en-US")
    if (!voice) {
      const baseLang = lang.split("-")[0];
      voice = availableVoices.find(v => v.lang.startsWith(baseLang));
    }
    
    // If still no match, try to find any voice with similar language
    if (!voice) {
      const baseLang = lang.split("-")[0];
      voice = availableVoices.find(v => v.lang.split("-")[0] === baseLang);
    }
    
    return voice || null;
  }

  // Text-to-Speech function - uses Voice Output Language (ttsLang)
  function speakText(text: string, langOverride?: string) {
    if (!text || typeof text !== "string") return;
    
    const cleaned = cleanForSpeech(text);
    if (!cleaned) return;

    // Always cancel any ongoing speech first
    try {
      window.speechSynthesis.cancel();
      currentUtteranceRef.current = null;
    } catch (e) {
      // Ignore cancellation errors
    }

    const utterance = new SpeechSynthesisUtterance(cleaned);
    utterance.rate = ttsRate;
    utterance.pitch = 1;
    
    // Use langOverride if provided, otherwise use current ttsLang (Voice Output Language)
    const finalLang = langOverride || ttsLang || "en-US";
    utterance.lang = finalLang;
    
    // Try to find and set matching voice
    const voice = getVoiceForLanguage(finalLang);
    if (voice) {
      utterance.voice = voice;
    }
    
    // Error handling - ignore "interrupted" errors (normal when canceling speech)
    utterance.onerror = (event: SpeechSynthesisErrorEvent) => {
      // "interrupted" is not a real error - it happens when we cancel speech
      if (event.error !== "interrupted") {
        console.error("Speech synthesis error:", event.error, event);
      }
      currentUtteranceRef.current = null;
    };
    
    utterance.onend = () => {
      currentUtteranceRef.current = null;
    };
    
    // Debug log for TTS language
    console.log("TTS Speaking:", {
      text: cleaned.substring(0, 50) + "...",
      lang: finalLang,
      voice: voice?.name || "default",
      ttsLang: ttsLang,
      autoRead: autoRead
    });
    
    currentUtteranceRef.current = utterance;
    window.speechSynthesis.speak(utterance);
  }

  function stopSpeaking() {
    // Cancel all ongoing speech - "interrupted" errors are expected and normal
    window.speechSynthesis.cancel();
    currentUtteranceRef.current = null;
    // Ensure all pending utterances are cleared
    try {
      if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
        window.speechSynthesis.cancel();
      }
    } catch (e) {
      // Ignore any errors during cancellation
    }
  }

  // Speech-to-Text function
  function startListening() {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      alert("Speech recognition not supported in this browser");
      return;
    }

    if (recognitionRef.current) {
      recognitionRef.current.stop();
    }

    const recognition = new SpeechRecognition();
    recognition.lang = sttLang;
    recognition.continuous = false;
    recognition.interimResults = false;

    recognition.onstart = () => {
      setIsListening(true);
    };

    recognition.onresult = (event: any) => {
      const transcript = event.results[0][0].transcript;
      setInput(transcript);
      setIsListening(false);
    };

    recognition.onerror = (event: any) => {
      console.error("Speech recognition error:", event.error);
      setIsListening(false);
      if (event.error === "not-allowed") {
        alert("Microphone permission denied. Please enable microphone access.");
      }
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    recognition.start();
  }

  // Get language instruction based on output language - STRONGER instructions
  function getLanguageInstruction(langCode: string): string {
    const langMap: Record<string, string> = {
      "te-IN": "CRITICAL: You MUST answer ONLY in Telugu (తెలుగు). Never use English or any other language. Use simple clear Telugu language. Do not mix languages at all.",
      "hi-IN": "CRITICAL: You MUST answer ONLY in Hindi (हिंदी). Never use English or any other language. Use simple clear Hindi language. Do not mix languages at all.",
      "en-US": "CRITICAL: You MUST answer ONLY in English. Never use any other language. Use simple clear English language.",
      "en-GB": "CRITICAL: You MUST answer ONLY in English (British). Never use any other language. Use simple clear English language.",
      "es-ES": "CRITICAL: You MUST answer ONLY in Spanish (Español). Never use English or any other language. Use simple clear Spanish language. Do not mix languages at all.",
      "es-MX": "CRITICAL: You MUST answer ONLY in Spanish (México). Never use English or any other language. Use simple clear Spanish language. Do not mix languages at all.",
      "fr-FR": "CRITICAL: You MUST answer ONLY in French (Français). Never use English or any other language. Use simple clear French language. Do not mix languages at all.",
      "de-DE": "CRITICAL: You MUST answer ONLY in German (Deutsch). Never use English or any other language. Use simple clear German language. Do not mix languages at all.",
      "it-IT": "CRITICAL: You MUST answer ONLY in Italian (Italiano). Never use English or any other language. Use simple clear Italian language. Do not mix languages at all.",
      "pt-BR": "CRITICAL: You MUST answer ONLY in Portuguese (Brasil). Never use English or any other language. Use simple clear Portuguese language. Do not mix languages at all.",
      "pt-PT": "CRITICAL: You MUST answer ONLY in Portuguese (Portugal). Never use English or any other language. Use simple clear Portuguese language. Do not mix languages at all.",
      "ru-RU": "CRITICAL: You MUST answer ONLY in Russian (Русский). Never use English or any other language. Use simple clear Russian language. Do not mix languages at all.",
      "ja-JP": "CRITICAL: You MUST answer ONLY in Japanese (日本語). Never use English or any other language. Use simple clear Japanese language. Do not mix languages at all.",
      "ko-KR": "CRITICAL: You MUST answer ONLY in Korean (한국어). Never use English or any other language. Use simple clear Korean language. Do not mix languages at all.",
      "zh-CN": "CRITICAL: You MUST answer ONLY in Chinese Simplified (简体中文). Never use English or any other language. Use simple clear Chinese language. Do not mix languages at all.",
      "zh-TW": "CRITICAL: You MUST answer ONLY in Chinese Traditional (繁體中文). Never use English or any other language. Use simple clear Chinese language. Do not mix languages at all.",
      "ar-SA": "CRITICAL: You MUST answer ONLY in Arabic (العربية). Never use English or any other language. Use simple clear Arabic language. Do not mix languages at all.",
      "ta-IN": "CRITICAL: You MUST answer ONLY in Tamil (தமிழ்). Never use English or any other language. Use simple clear Tamil language. Do not mix languages at all.",
      "bn-IN": "CRITICAL: You MUST answer ONLY in Bengali (বাংলা). Never use English or any other language. Use simple clear Bengali language. Do not mix languages at all.",
      "mr-IN": "CRITICAL: You MUST answer ONLY in Marathi (मराठी). Never use English or any other language. Use simple clear Marathi language. Do not mix languages at all.",
      "gu-IN": "CRITICAL: You MUST answer ONLY in Gujarati (ગુજરાતી). Never use English or any other language. Use simple clear Gujarati language. Do not mix languages at all.",
      "kn-IN": "CRITICAL: You MUST answer ONLY in Kannada (ಕನ್ನಡ). Never use English or any other language. Use simple clear Kannada language. Do not mix languages at all.",
      "ml-IN": "CRITICAL: You MUST answer ONLY in Malayalam (മലയാളം). Never use English or any other language. Use simple clear Malayalam language. Do not mix languages at all.",
      "th-TH": "CRITICAL: You MUST answer ONLY in Thai (ไทย). Never use English or any other language. Use simple clear Thai language. Do not mix languages at all.",
      "vi-VN": "CRITICAL: You MUST answer ONLY in Vietnamese (Tiếng Việt). Never use English or any other language. Use simple clear Vietnamese language. Do not mix languages at all.",
      "nl-NL": "CRITICAL: You MUST answer ONLY in Dutch (Nederlands). Never use English or any other language. Use simple clear Dutch language. Do not mix languages at all.",
      "pl-PL": "CRITICAL: You MUST answer ONLY in Polish (Polski). Never use English or any other language. Use simple clear Polish language. Do not mix languages at all.",
      "tr-TR": "CRITICAL: You MUST answer ONLY in Turkish (Türkçe). Never use English or any other language. Use simple clear Turkish language. Do not mix languages at all.",
    };

    return langMap[langCode] || `CRITICAL: You MUST answer ONLY in ${langCode}. Never use any other language. Use simple clear language. Do not mix languages at all.`;
  }

  function getModeInstruction(mode: Mode, userQuestion: string): string {
    if (mode === "Custom") return userQuestion;
    
    const instructions: Record<Mode, string> = {
      Custom: userQuestion,
      Describe: "Describe the image clearly for a visually impaired user.",
      OCR: "Extract all readable text exactly, preserve formatting, mention uncertain words.",
      Safety: "Identify hazards/obstacles and safety concerns. Be concise and actionable.",
      Summary: "Provide a 3-bullet summary and key objects."
    };

    return instructions[mode] || userQuestion;
  }

  // API request function with language enforcement
  async function makeApiRequest(
    userQuestion: string,
    isRetry: boolean = false
  ): Promise<{ answer: string } | { error: string }> {
    // Runtime check: outputLanguage must be present
    if (!outputLang) {
      console.error("CRITICAL: outputLanguage is missing!");
      return { error: "Language selection is required" };
    }

    // Get language instruction - make it STRONGER on retry
    const langInstruction = getLanguageInstruction(outputLang);
    const langName = LANGUAGES.find(l => l.code === outputLang)?.name || outputLang;
    
    // Get mode instruction
    const modeInstruction = mode === "Custom" 
      ? userQuestion 
      : getModeInstruction(mode, userQuestion);
    
    // Create ULTRA-STRONG language instruction (even stronger on retry)
    const retryPrefix = isRetry ? "🚨 RETRY DUE TO LANGUAGE MISMATCH 🚨\n" : "";
    const langEmphasis = isRetry
      ? `\n\n═══════════════════════════════════════
🚨 CRITICAL: RETRY - LANGUAGE LOCK ENFORCED 🚨
═══════════════════════════════════════
You MUST respond EXCLUSIVELY in ${langName} (${outputLang}).
DO NOT use French, English, Hindi (if not selected), Telugu, or ANY other language.
ONLY use ${langName}. This is MANDATORY and takes highest priority.
If you use any other language, the response is INCORRECT and will be rejected.
Previous response was in wrong language. This is a retry with STRICT language enforcement.
═══════════════════════════════════════\n\n`
      : `\n\n═══════════════════════════════════════
⚠️ CRITICAL LANGUAGE REQUIREMENT ⚠️
═══════════════════════════════════════
You MUST respond EXCLUSIVELY in ${langName} (${outputLang}).
DO NOT use Hindi, English, Telugu (if not selected), or ANY other language.
ONLY use ${langName}. This is MANDATORY and takes highest priority.
If you use any other language, the response is INCORRECT.
═══════════════════════════════════════\n\n`;
    
    const finalQuestion = mode === "Custom"
      ? `${retryPrefix}${langInstruction}${langEmphasis}User question: ${userQuestion}`
      : `${retryPrefix}${langInstruction}${langEmphasis}${modeInstruction}`;
    
    // Debug logs
    console.log("=== VisionTalk Request ===");
    console.log("Conversation ID:", conversationId);
    console.log("Selected Output Language:", outputLang, langName);
    console.log("Is Retry:", isRetry);
    console.log("Language Instruction:", langInstruction);
    console.log("Final Question (first 200 chars):", finalQuestion.substring(0, 200));
    
    try {
      const API_BASE = (import.meta.env.VITE_API_BASE_URL || "https://visiontalk-backend.vercel.app").replace(/\/$/, "");
      const res = await fetch(`${API_BASE}/api/visiontalk`, {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          "X-Output-Language": outputLang,
          "X-Conversation-Id": conversationId,
          "X-Mode": mode,
        },
        body: JSON.stringify({ 
          imageBase64: image, 
          question: finalQuestion,
          outputLanguage: outputLang,
          conversationId: conversationId,
          mode: mode,
          forceLanguage: isRetry, // Flag for backend to enforce language
        })
      });

      // Safe JSON parse with error handling
      const data = await res.json().catch(() => ({}));

      // Check if response is ok
      if (!res.ok) {
        const errorMsg = data?.error || `Request failed (status ${res.status})`;
        return { error: errorMsg };
      }

      // Prevent undefined - ensure we always have a valid message
      if (!data?.answer || typeof data.answer !== "string") {
        return { error: "No response received" };
      }

      return { answer: data.answer };
    } catch (error) {
      console.error("API request error:", error);
      return { error: `Network error: ${error instanceof Error ? error.message : "Unknown error"}` };
    }
  }

  async function send() {
    if (!image || !input.trim()) return;
    
    const userQuestion = input.trim();
    setLoading(true);
    setRetryAttempt(false);
    
    try {
      // First attempt
      const result = await makeApiRequest(userQuestion, false);

      // Handle error response
      if ("error" in result) {
        const errorMsg = result.error;
        setMessages(prev => [
          ...prev,
          {
            id: Date.now().toString(),
            role: "user",
            content: userQuestion,
            timestamp: new Date()
          },
          {
            id: (Date.now() + 1).toString(),
            role: "bot",
            content: errorMsg,
            timestamp: new Date()
          }
        ]);
        setInput("");
        return;
      }

      const botResponse = result.answer;
      
      // Language detection - check if response matches expected language
      const languageMatches = detectLanguageMatch(botResponse, outputLang);
      
      console.log("=== VisionTalk Response ===");
      console.log("Bot Response (first 200 chars):", botResponse.substring(0, 200));
      console.log("Expected Language:", LANGUAGES.find(l => l.code === outputLang)?.name || outputLang);
      console.log("Language Match:", languageMatches);
      
      // If language mismatch detected, retry once with stronger constraint
      if (!languageMatches && !retryAttempt) {
        console.warn("⚠️ Language mismatch detected! Retrying with stronger language constraint...");
        console.log("Conversation ID:", conversationId);
        console.log("Selected Language:", outputLang);
        console.log("Response snippet:", botResponse.substring(0, 100));
        
        setRetryAttempt(true);
        
        // Retry with stronger language constraint
        const retryResult = await makeApiRequest(userQuestion, true);
        
        if ("error" in retryResult) {
          // If retry also fails, show fallback message in selected language
          const fallbackMsg = getFallbackMessage(outputLang);
          setMessages(prev => [
            ...prev,
            {
              id: Date.now().toString(),
              role: "user",
              content: userQuestion,
              timestamp: new Date()
            },
            {
              id: (Date.now() + 1).toString(),
              role: "bot",
              content: fallbackMsg,
              timestamp: new Date()
            }
          ]);
          setInput("");
          return;
        }
        
        const retryResponse = retryResult.answer;
        const retryLanguageMatches = detectLanguageMatch(retryResponse, outputLang);
        
        // If retry still doesn't match, show fallback
        if (!retryLanguageMatches) {
          console.error("❌ Retry still returned wrong language. Showing fallback message.");
          const fallbackMsg = getFallbackMessage(outputLang);
          setMessages(prev => [
            ...prev,
            {
              id: Date.now().toString(),
              role: "user",
              content: userQuestion,
              timestamp: new Date()
            },
            {
              id: (Date.now() + 1).toString(),
              role: "bot",
              content: fallbackMsg,
              timestamp: new Date()
            }
          ]);
          setInput("");
          return;
        }
        
        // Retry succeeded with correct language
        setMessages(prev => [
          ...prev,
          {
            id: Date.now().toString(),
            role: "user",
            content: userQuestion,
            timestamp: new Date()
          },
          {
            id: (Date.now() + 1).toString(),
            role: "bot",
            content: retryResponse,
            timestamp: new Date()
          }
        ]);
        
        // Auto-speak if enabled - use Voice Output Language (ttsLang)
        if (autoRead) {
          speakText(retryResponse); // Uses ttsLang from state
        }
        
        setInput("");
        return;
      }
      
      // Language matches or we've already retried - proceed normally
      setMessages(prev => [
        ...prev,
        {
          id: Date.now().toString(),
          role: "user",
          content: userQuestion,
          timestamp: new Date()
        },
        {
          id: (Date.now() + 1).toString(),
          role: "bot",
          content: botResponse,
          timestamp: new Date()
        }
      ]);
      
      // Auto-speak if enabled - use Voice Output Language (ttsLang)
      if (autoRead) {
        speakText(botResponse); // Uses ttsLang from state
      }
      
      setInput("");
    } finally {
      setLoading(false);
      setRetryAttempt(false);
    }
  }

  const handleKeyPress = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !loading && image && input.trim()) {
      send();
    }
  };

  function copyToClipboard(text: string) {
    navigator.clipboard.writeText(text).then(() => {
      // Could add toast notification here
    });
  }

  function closeDownloadModal() {
    setShowDownloadModal(false);
    setDownloadFileName("");
  }

  function openDownloadModal() {
    const defaultName = `visiontalk-chat-${new Date().toISOString().split("T")[0]}`;
    setDownloadFileName(defaultName);
    // Always set download language to current output language
    setDownloadLang(outputLang);
    setShowDownloadModal(true);
  }

  // Show toast notification
  function showToast(message: string) {
    // Simple toast implementation
    const toast = document.createElement("div");
    toast.textContent = message;
    toast.style.cssText = `
      position: fixed;
      bottom: 24px;
      right: 24px;
      background: var(--card);
      color: var(--text);
      padding: 12px 20px;
      border-radius: 10px;
      box-shadow: var(--shadow);
      z-index: 10000;
      font-size: 14px;
      font-weight: 500;
      animation: slideIn 0.3s ease;
    `;
    document.body.appendChild(toast);
    setTimeout(() => {
      toast.style.animation = "slideOut 0.3s ease";
      setTimeout(() => document.body.removeChild(toast), 300);
    }, 3000);
  }

  function handleDownload(format: "txt" | "pdf" | "docx" | "json", skipModal: boolean = false) {
    // Check if messages are empty (excluding system message)
    const userMessages = messages.filter(m => m.role !== "system");
    if (userMessages.length === 0) {
      alert("No conversation to export. Please start a conversation first.");
      return;
    }

    const now = new Date();
    const timestamp = `${now.getFullYear()}_${String(now.getMonth() + 1).padStart(2, "0")}_${String(now.getDate()).padStart(2, "0")}_${String(now.getHours()).padStart(2, "0")}${String(now.getMinutes()).padStart(2, "0")}`;
    
    const fileName = skipModal 
      ? `visiontalk_chat_${timestamp}`
      : (downloadFileName.trim() || `visiontalk-chat-${new Date().toISOString().split("T")[0]}`);
    const sanitized = fileName.replace(/[^a-z0-9]/gi, "_").toLowerCase();
    
    // Export uses messages as-is (they're already in the selected output language)
    const exportMeta = {
      fileName: sanitized,
      mode: settings.mode,
      outputLang: settings.outputLanguage, // Output language used for conversation
      voiceLang: ttsLang, // Voice Output Language
      exportDate: new Date(),
    };

    const exportMessages: ExportMessage[] = messages.map(m => ({
      id: m.id,
      role: m.role,
      content: m.content,
      timestamp: m.timestamp,
    }));

    try {
      switch (format) {
        case "txt":
          exportTxt(exportMessages, exportMeta, LANGUAGES);
          showToast("Downloaded TXT");
          break;
        case "pdf":
          exportPdf(exportMessages, exportMeta, LANGUAGES)
            .then(() => showToast("Downloaded PDF"))
            .catch(err => {
              console.error("Error exporting PDF:", err);
              alert("Error exporting PDF file. Please try again.");
            });
          break;
        case "docx":
          exportDocx(exportMessages, exportMeta, LANGUAGES)
            .then(() => showToast("Downloaded DOCX"))
            .catch(err => {
              console.error("Error exporting DOCX:", err);
              alert("Error exporting DOCX file. Please try again.");
            });
          break;
        case "json":
          exportJson(exportMessages, exportMeta, LANGUAGES);
          showToast("Downloaded JSON");
          break;
      }
      if (!skipModal) {
        closeDownloadModal();
      }
      setShowDownloadDropdown(false);
    } catch (error) {
      console.error("Export error:", error);
      alert("Error exporting file. Please try again.");
    }
  }

  // Regenerate last answer with current language and mode
  async function regenerateLastAnswer() {
    // Find last user message
    const lastUserMessage = [...messages].reverse().find(m => m.role === "user");
    if (!lastUserMessage) {
      alert("No previous question to regenerate.");
      return;
    }

    if (!image) {
      alert("Please upload an image first.");
      return;
    }

    // Remove the last bot response if it exists
    setMessages(prev => {
      const newMessages = [...prev];
      const lastBotIndex = newMessages.findLastIndex(m => m.role === "bot");
      if (lastBotIndex > -1) {
        newMessages.splice(lastBotIndex, 1);
      }
      return newMessages;
    });

    // Use the last user question directly in the API call
    const userQuestion = lastUserMessage.content;
    
    // Get language instruction - make it STRONGER and more explicit
    const langInstruction = getLanguageInstruction(outputLang);
    
    // Get mode instruction
    const modeInstruction = mode === "Custom" 
      ? userQuestion 
      : getModeInstruction(mode, userQuestion);
    
    // Combine: language instruction FIRST and STRONGEST, then mode instruction/question
    const langName = LANGUAGES.find(l => l.code === outputLang)?.name || outputLang;
    const langCode = outputLang;
    
    // Create ULTRA-STRONG language instruction
    const retryPrefix = "🔄 REGENERATING WITH CURRENT LANGUAGE SETTINGS 🔄\n";
    const langEmphasis = `\n\n═══════════════════════════════════════
⚠️ CRITICAL LANGUAGE REQUIREMENT ⚠️
═══════════════════════════════════════
You MUST respond EXCLUSIVELY in ${langName} (${langCode}).
DO NOT use Hindi, English, Telugu (if not selected), or ANY other language.
ONLY use ${langName}. This is MANDATORY and takes highest priority.
If you use any other language, the response is INCORRECT.
═══════════════════════════════════════\n\n`;
    
    const finalQuestion = mode === "Custom"
      ? `${retryPrefix}${langInstruction}${langEmphasis}User question: ${userQuestion}`
      : `${retryPrefix}${langInstruction}${langEmphasis}${modeInstruction}`;
    
    setLoading(true);
    setRetryAttempt(false);
    
    try {
      const result = await makeApiRequest(userQuestion, false);

      // Handle error response
      if ("error" in result) {
        const errorMsg = result.error;
        setMessages(prev => [
          ...prev,
          {
            id: (Date.now() + 1).toString(),
            role: "bot",
            content: errorMsg,
            timestamp: new Date()
          }
        ]);
        return;
      }

      const botResponse = result.answer;
      
      // Language detection - check if response matches expected language
      const languageMatches = detectLanguageMatch(botResponse, outputLang);
      
      // If language mismatch detected, retry once with stronger constraint
      if (!languageMatches && !retryAttempt) {
        setRetryAttempt(true);
        const retryResult = await makeApiRequest(userQuestion, true);
        
        if ("error" in retryResult) {
          const fallbackMsg = getFallbackMessage(outputLang);
          setMessages(prev => [
            ...prev,
            {
              id: (Date.now() + 1).toString(),
              role: "bot",
              content: fallbackMsg,
              timestamp: new Date()
            }
          ]);
          return;
        }
        
        const retryResponse = retryResult.answer;
        const retryLanguageMatches = detectLanguageMatch(retryResponse, outputLang);
        
        if (!retryLanguageMatches) {
          const fallbackMsg = getFallbackMessage(outputLang);
          setMessages(prev => [
            ...prev,
            {
              id: (Date.now() + 1).toString(),
              role: "bot",
              content: fallbackMsg,
              timestamp: new Date()
            }
          ]);
          return;
        }
        
        // Retry succeeded with correct language
        setMessages(prev => [
          ...prev,
          {
            id: (Date.now() + 1).toString(),
            role: "bot",
            content: retryResponse,
            timestamp: new Date()
          }
        ]);
        
        // Auto-speak if enabled
        if (autoRead) {
          speakText(retryResponse);
        }
        return;
      }
      
      // Language matches - proceed normally
      setMessages(prev => [
        ...prev,
        {
          id: (Date.now() + 1).toString(),
          role: "bot",
          content: botResponse,
          timestamp: new Date()
        }
      ]);
      
      // Auto-speak if enabled
      if (autoRead) {
        speakText(botResponse);
      }
    } finally {
      setLoading(false);
      setRetryAttempt(false);
    }
  }

  function clearChat() {
    if (window.confirm("Are you sure you want to clear the chat?")) {
      setMessages([
        {
          id: "0",
          role: "system",
          content: "Hello! I'm VisionTalk, a helpful assistant for visually impaired users. Upload a photo and ask me any questions about it.",
          timestamp: new Date()
        }
      ]);
      stopSpeaking();
    }
  }

  const isSendDisabled = !image || !input.trim() || loading;
  const modes: Mode[] = ["Custom", "Describe", "OCR", "Safety", "Summary"];

  return (
    <div className="visiontalk-app">
      {/* Sticky Header */}
      <header className="app-header">
        <div className="header-content">
          <div className="header-left">
            <h1 className="app-title">VisionTalk</h1>
            <p className="app-subtitle">AI-powered image assistant for visually impaired users</p>
          </div>
          <div className="header-right">
            <div className="download-dropdown-wrapper">
              <button 
                onClick={() => setShowDownloadDropdown(!showDownloadDropdown)} 
                disabled={messages.filter(m => m.role !== "system").length === 0}
                className="btn-download-pill" 
                title="Download chat"
              >
                <Download size={16} />
                <span>Download</span>
                <ChevronDown size={14} />
              </button>
                    {showDownloadDropdown && (
                      <div className="download-dropdown">
                        <button 
                          onClick={() => { 
                            handleDownload("pdf", true); 
                            setShowDownloadDropdown(false); 
                          }} 
                          disabled={messages.filter(m => m.role !== "system").length === 0}
                          className="dropdown-item"
                        >
                          <Download size={16} />
                          <span>Export as PDF</span>
                        </button>
                        <button 
                          onClick={() => { 
                            handleDownload("docx", true); 
                            setShowDownloadDropdown(false); 
                          }} 
                          disabled={messages.filter(m => m.role !== "system").length === 0}
                          className="dropdown-item"
                        >
                          <Download size={16} />
                          <span>Export as DOCX</span>
                        </button>
                        <button 
                          onClick={() => { 
                            handleDownload("txt", true); 
                            setShowDownloadDropdown(false); 
                          }} 
                          disabled={messages.filter(m => m.role !== "system").length === 0}
                          className="dropdown-item"
                        >
                          <Download size={16} />
                          <span>Export as TXT</span>
                        </button>
                        <button 
                          onClick={() => { 
                            handleDownload("json", true); 
                            setShowDownloadDropdown(false); 
                          }} 
                          disabled={messages.filter(m => m.role !== "system").length === 0}
                          className="dropdown-item"
                        >
                          <Download size={16} />
                          <span>Export as JSON</span>
                        </button>
                      </div>
                    )}
            </div>
            <button
              onClick={() => setTheme(theme === "light" ? "dark" : "light")}
              className="theme-toggle"
              aria-label="Toggle dark mode"
            >
              {theme === "light" ? <Moon size={20} /> : <Sun size={20} />}
            </button>
          </div>
        </div>
      </header>

      <div className="app-container">
        <div className="app-layout">
          {/* Left Panel */}
          <aside className="left-panel">
            <div className="image-card">
              <div className="card-title-row">
                <h3 className="card-title">Image</h3>
                <div className="card-title-icons">
                  <span className="icon-dots">⋯</span>
                  <ChevronDown size={16} className="icon-chevron" />
                </div>
              </div>
              {image ? (
                <>
                  <div className="image-preview-wrapper">
                    <img src={image} alt="Preview" className="image-preview" />
                  </div>
                  <div className="image-info">
                    <span className="file-pill">{fileName}</span>
                    <button
                      onClick={() => fileInputRef.current?.click()}
                      className="btn-secondary"
                    >
                      Change
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="image-placeholder">
                    <div className="placeholder-icon">🖼️</div>
                    <p>No image uploaded</p>
                    <p className="placeholder-hint">Upload an image to get started</p>
                  </div>
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="btn-upload-primary"
                  >
                    Upload an image to get started
                  </button>
                </>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleImage}
                className="file-input-hidden"
                id="file-input"
                aria-label="Choose image file"
                disabled={loading}
              />
            </div>

            <div className="modes-card">
              <div className="card-title-row">
                <h3 className="card-title">Mode</h3>
                <ChevronDown size={16} className="icon-chevron" />
              </div>
              <div className="mode-chips">
                {modes.map((m) => (
                  <button
                    key={m}
                    onClick={() => updateMode(m)}
                    className={`mode-chip ${mode === m ? "active" : ""}`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <div className="settings-card voice-assistant-card">
              <div className="card-title-row">
                <div className="card-title-with-icon">
                  <Mic size={18} />
                  <h3 className="card-title">Voice Assistant</h3>
                </div>
                <ChevronDown size={16} className="icon-chevron" />
              </div>
              <div className="current-settings-indicator">
                <div className="setting-badge">
                  <span className="badge-label">Current:</span>
                  <span className="badge-value">{LANGUAGES.find(l => l.code === outputLang)?.name || outputLang}</span>
                </div>
                {autoRead && (
                  <div className="setting-badge active">
                    <span className="badge-label">Auto Read:</span>
                    <span className="badge-value">ON</span>
                  </div>
                )}
              </div>
              <div className="setting-item">
                <label>Output Language (Bot Response):</label>
                <select
                  value={outputLang}
                  onChange={(e) => {
                    updateOutputLanguage(e.target.value);
                    setSettingsChanged(true);
                    setTimeout(() => setSettingsChanged(false), 2000);
                  }}
                  className="select-input"
                >
                  {LANGUAGES.map(lang => (
                    <option key={lang.code} value={lang.code}>{lang.name}</option>
                  ))}
                </select>
                <small className="form-hint">
                  Next response will be in: <strong>{LANGUAGES.find(l => l.code === outputLang)?.name || outputLang}</strong>
                  <br />
                  <span style={{ color: "var(--primary)", fontWeight: 500 }}>⚠️ This applies to NEW messages only. Existing messages won't change.</span>
                </small>
              </div>
              <div className="setting-item">
                <label>
                  <input
                    type="checkbox"
                    checked={autoRead}
                    onChange={(e) => {
                      setAutoRead(e.target.checked);
                      setSettingsChanged(true);
                      setTimeout(() => setSettingsChanged(false), 2000);
                    }}
                  />
                  <span>Auto Read</span>
                </label>
                <small className="form-hint">{autoRead ? "Bot responses will be spoken automatically" : "Click 🔊 to replay messages"}</small>
              </div>
              <div className="setting-item">
                <label>Voice Output Language:</label>
                <select
                  value={ttsLang}
                  onChange={(e) => {
                    const newLang = e.target.value;
                    setTtsLang(newLang);
                    setSettingsChanged(true);
                    setTimeout(() => setSettingsChanged(false), 2000);
                    
                    // Cancel current speech immediately
                    stopSpeaking();
                    
                    // If Auto Read is ON, automatically play the last bot answer in new voice language
                    if (autoRead) {
                      const lastBotMessage = [...messages].reverse().find(m => m.role === "bot");
                      if (lastBotMessage) {
                        // Use the new language for speaking
                        speakText(lastBotMessage.content, newLang);
                      }
                    }
                  }}
                  className="select-input"
                >
                  {LANGUAGES.map(lang => (
                    <option key={lang.code} value={lang.code}>{lang.name}</option>
                  ))}
                </select>
                <small className="form-hint">
                  Voice: <strong>{LANGUAGES.find(l => l.code === ttsLang)?.name || ttsLang}</strong> (auto-synced with Output Language)
                  <br />
                  <span style={{ color: "var(--primary)", fontWeight: 500 }}>🔊 Audio will use this language for NEW responses</span>
                </small>
              </div>
              <div className="setting-item">
                <label>Input Language (Mic):</label>
                <select
                  value={sttLang}
                  onChange={(e) => {
                    setSttLang(e.target.value);
                    setSettingsChanged(true);
                    setTimeout(() => setSettingsChanged(false), 2000);
                  }}
                  className="select-input"
                >
                  {LANGUAGES.map(lang => (
                    <option key={lang.code} value={lang.code}>{lang.name}</option>
                  ))}
                </select>
                <small className="form-hint">Mic will listen in: <strong>{LANGUAGES.find(l => l.code === sttLang)?.name || sttLang}</strong></small>
              </div>
              <div className="setting-item">
                <label>Speech Rate:</label>
                <div className="speech-rate-wrapper">
                  <input
                    type="range"
                    min="0.5"
                    max="1.5"
                    step="0.1"
                    value={ttsRate}
                    onChange={(e) => {
                      setTtsRate(parseFloat(e.target.value));
                      setSettingsChanged(true);
                      setTimeout(() => setSettingsChanged(false), 2000);
                    }}
                    className="speech-rate-slider"
                  />
                  <div className="speech-rate-display">
                    <div className="waveform-decoration">
                      <span className="wave-bar"></span>
                      <span className="wave-bar"></span>
                      <span className="wave-bar"></span>
                      <span className="wave-bar"></span>
                      <span className="wave-bar"></span>
                    </div>
                    <span className="rate-value">{Math.round(ttsRate * 100)}%</span>
                  </div>
                </div>
                <small className="form-hint">Current rate: <strong>{ttsRate}x</strong></small>
              </div>
              <div className="voice-actions">
                <button
                  onClick={() => {
                    const lastBotMessage = [...messages].reverse().find(m => m.role === "bot");
                    if (lastBotMessage) {
                      speakText(lastBotMessage.content); // Uses ttsLang from state
                    } else {
                      alert("No bot message to play.");
                    }
                  }}
                  className="btn-voice-action"
                  aria-label="Play last answer"
                >
                  <Volume2 size={16} />
                  <span>Play</span>
                </button>
                <button
                  onClick={stopSpeaking}
                  className="btn-voice-action"
                  aria-label="Stop speaking"
                >
                  <VolumeX size={16} />
                  <span>Stop</span>
                </button>
                <button
                  onClick={startListening}
                  disabled={loading}
                  className={`btn-voice-action ${isListening ? "listening" : ""}`}
                  aria-label="Start listening"
                >
                  <Mic size={16} />
                  <span>Start Listening</span>
                </button>
              </div>
            </div>
          </aside>

          {/* Right Panel */}
          <main className="right-panel">
            <div className="chat-card">
              <div className="chat-header">
                <h3 className="card-title">Conversation</h3>
                <div className="chat-actions">
                  <button 
                    onClick={regenerateLastAnswer}
                    disabled={loading || messages.filter(m => m.role === "user").length === 0}
                    className="icon-btn-small" 
                    title="Regenerate last answer"
                  >
                    <Copy size={16} />
                  </button>
                  <button onClick={clearChat} className="icon-btn-small" title="Clear chat">
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
              <div className="chat-messages" role="log" aria-live="polite">
                {messages.length === 1 && messages[0].role === "system" ? (
                  <div className="chat-empty">
                    <p>Start a conversation by asking about your image</p>
                    <div className="suggested-questions">
                      <button onClick={() => setInput("What's in this image?")} className="suggestion-chip">
                        What's in this image?
                      </button>
                      <button onClick={() => setInput("Describe this image")} className="suggestion-chip">
                        Describe this image
                      </button>
                      <button onClick={() => setInput("Are there any safety concerns?")} className="suggestion-chip">
                        Are there any safety concerns?
                      </button>
                    </div>
                  </div>
                ) : (
                  messages.map((m) => {
                    const isSystem = m.role === "system";
                    const isUser = m.role === "user";
                    const isBot = m.role === "bot";

                    return (
                      <div
                        key={m.id}
                        className={`message ${isSystem ? "message-system" : isUser ? "message-user" : "message-bot"}`}
                      >
                        <div className="message-header">
                          <span className="message-label">
                            {isUser ? "You" : isBot ? "Bot" : "System"}
                          </span>
                          <span className="message-time">
                            {m.timestamp.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                          </span>
                          {isBot && (
                            <div className="message-actions">
                              <button
                                onClick={() => {
                                  speakText(m.content); // Uses ttsLang from state
                                }}
                                className="icon-btn-small"
                                aria-label="Replay message"
                                title="Replay"
                              >
                                <Volume2 size={14} />
                              </button>
                              <button
                                onClick={stopSpeaking}
                                className="icon-btn-small"
                                aria-label="Stop speaking"
                                title="Stop"
                              >
                                <VolumeX size={14} />
                              </button>
                              <button
                                onClick={() => copyToClipboard(m.content)}
                                className="icon-btn-small"
                                aria-label="Copy message"
                                title="Copy"
                              >
                                <Copy size={14} />
                              </button>
                            </div>
                          )}
                          {isUser && (
                            <button
                              onClick={() => copyToClipboard(m.content)}
                              className="icon-btn-small"
                              aria-label="Copy message"
                              title="Copy"
                            >
                              <Copy size={14} />
                            </button>
                          )}
                        </div>
                        <div className="message-content">
                          {isBot ? (
                            <div className="bot-message md">
                              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                                {m.content}
                              </ReactMarkdown>
                            </div>
                          ) : (
                            <span>{m.content}</span>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
                {loading && (
                  <div className="loading-message">
                    <div className="spinner"></div>
                    <span>Analyzing image…</span>
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>
            </div>

            <div className="composer-card">
              <div className="composer-controls">
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="btn-choose-file"
                  aria-label="Choose image file"
                  disabled={loading}
                >
                  Choose File
                </button>
                <div className="text-input-wrapper">
                  <input
                    type="text"
                    value={input}
                    onChange={e => setInput(e.target.value)}
                    onKeyPress={handleKeyPress}
                    placeholder="Ask a question about the image…"
                    className="text-input"
                    aria-label="Question input"
                    disabled={loading || isListening}
                  />
                  <button
                    onClick={startListening}
                    disabled={loading}
                    className={`mic-btn-inline ${isListening ? "listening" : ""}`}
                    aria-label="Start voice input"
                    title="Start voice input"
                  >
                    {isListening ? <MicOff size={18} /> : <Mic size={18} />}
                  </button>
                </div>
                <button
                  onClick={send}
                  disabled={isSendDisabled}
                  className="btn-primary"
                  aria-label="Send message"
                >
                  {loading ? "Sending..." : "Send"}
                </button>
              </div>
            </div>

            <div className="quick-actions-card">
              <h3 className="card-title">Quick Actions</h3>
              <ul className="quick-actions-list">
                <li>Describe what's in the picture?</li>
                <li>Read all text in the image (OCR)</li>
                <li>Identify potential dangers</li>
              </ul>
              <div className="quick-actions-decoration">
                <div className="waveform-strip">
                  <span className="wave-bar"></span>
                  <span className="wave-bar"></span>
                  <span className="wave-bar"></span>
                  <span className="wave-bar"></span>
                  <span className="wave-bar"></span>
                </div>
                <Mic size={16} />
              </div>
            </div>
          </main>
        </div>
      </div>

      {/* Download Modal */}
      {showDownloadModal && (
        <div className="modal-overlay" onClick={closeDownloadModal}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Download Chat</h3>
              <button onClick={closeDownloadModal} className="modal-close" aria-label="Close">
                ×
              </button>
            </div>
            <div className="modal-body">
              <div className="form-group">
                <label htmlFor="download-filename">File Name:</label>
                <input
                  id="download-filename"
                  type="text"
                  value={downloadFileName}
                  onChange={(e) => setDownloadFileName(e.target.value)}
                  className="form-input"
                  placeholder="Enter filename (without extension)"
                  autoFocus
                />
                <small className="form-hint">File will be saved as: {downloadFileName.trim() || "visiontalk-chat"}.txt</small>
              </div>
              <div className="form-group">
                <label htmlFor="download-lang">Language for Export:</label>
                <select
                  id="download-lang"
                  value={downloadLang}
                  onChange={(e) => setDownloadLang(e.target.value)}
                  className="form-input"
                >
                  {LANGUAGES.map(lang => (
                    <option key={lang.code} value={lang.code}>{lang.name}</option>
                  ))}
                </select>
                <small className="form-hint">This affects date/time formatting in the exported file</small>
              </div>
              <div className="form-group">
                <label>Export Format:</label>
                <div className="format-buttons">
                  <button onClick={() => handleDownload("txt")} className="format-btn">
                    TXT
                  </button>
                  <button onClick={() => handleDownload("pdf")} className="format-btn">
                    PDF
                  </button>
                  <button onClick={() => handleDownload("docx")} className="format-btn">
                    DOCX
                  </button>
                  <button onClick={() => handleDownload("json")} className="format-btn">
                    JSON
                  </button>
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button onClick={closeDownloadModal} className="btn-secondary">
                Cancel
              </button>
            </div>
          </div>
      </div>
      )}
    </div>
  );
}