import React, { createContext, useContext, useState, useEffect, ReactNode } from "react";

interface ConversationSettings {
  outputLanguage: string;
  conversationId: string;
  mode: "Custom" | "Describe" | "OCR" | "Safety" | "Summary";
}

interface ConversationSettingsContextType {
  settings: ConversationSettings;
  updateOutputLanguage: (lang: string) => void;
  updateMode: (mode: ConversationSettings["mode"]) => void;
  resetConversation: () => void;
}

const ConversationSettingsContext = createContext<ConversationSettingsContextType | undefined>(undefined);

const STORAGE_KEY = "visiontalk.conversationSettings";
const DEFAULT_LANGUAGE = "hi-IN"; // Default to Hindi as per requirements

export function ConversationSettingsProvider({ children }: { children: ReactNode }) {
  // Load from localStorage on mount
  const loadSettings = (): ConversationSettings => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        return {
          outputLanguage: parsed.outputLanguage || DEFAULT_LANGUAGE,
          conversationId: parsed.conversationId || generateConversationId(),
          mode: parsed.mode || "Custom",
        };
      }
    } catch (error) {
      console.error("Error loading conversation settings:", error);
    }
    return {
      outputLanguage: DEFAULT_LANGUAGE,
      conversationId: generateConversationId(),
      mode: "Custom",
    };
  };

  const generateConversationId = (): string => {
    return `conv_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  };

  const [settings, setSettings] = useState<ConversationSettings>(loadSettings);

  // Persist to localStorage whenever settings change
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch (error) {
      console.error("Error saving conversation settings:", error);
    }
  }, [settings]);

  const updateOutputLanguage = (lang: string) => {
    setSettings(prev => ({ ...prev, outputLanguage: lang }));
  };

  const updateMode = (mode: ConversationSettings["mode"]) => {
    setSettings(prev => ({ ...prev, mode }));
  };

  const resetConversation = () => {
    const newSettings: ConversationSettings = {
      outputLanguage: settings.outputLanguage, // Keep language
      conversationId: generateConversationId(),
      mode: "Custom",
    };
    setSettings(newSettings);
  };

  return (
    <ConversationSettingsContext.Provider
      value={{
        settings,
        updateOutputLanguage,
        updateMode,
        resetConversation,
      }}
    >
      {children}
    </ConversationSettingsContext.Provider>
  );
}

export function useConversationSettings() {
  const context = useContext(ConversationSettingsContext);
  if (context === undefined) {
    throw new Error("useConversationSettings must be used within a ConversationSettingsProvider");
  }
  return context;
}
