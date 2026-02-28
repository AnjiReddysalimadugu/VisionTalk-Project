/**
 * Language Detection Utility
 * Detects if a response matches the expected language
 */

// Language-specific character ranges and common words
const LANGUAGE_PATTERNS: Record<string, { ranges: RegExp[]; words: string[] }> = {
  "hi-IN": {
    ranges: [/[\u0900-\u097F]/], // Devanagari script
    words: ["है", "में", "के", "को", "से", "पर", "की", "का", "हो", "नहीं"]
  },
  "te-IN": {
    ranges: [/[\u0C00-\u0C7F]/], // Telugu script
    words: ["ఉంది", "లో", "కి", "నుండి", "పై", "యొక్క", "అవుతుంది", "కాదు"]
  },
  "ta-IN": {
    ranges: [/[\u0B80-\u0BFF]/], // Tamil script
    words: ["உள்ளது", "இல்", "க்கு", "இருந்து", "மீது", "இன்", "ஆகும்", "இல்லை"]
  },
  "fr-FR": {
    ranges: [/^[A-Za-z\s.,!?'-]+$/], // Latin script
    words: ["bonjour", "merci", "sur", "cette", "image", "dans", "avec", "pour", "est", "sont"]
  },
  "en-US": {
    ranges: [/^[A-Za-z\s.,!?'-]+$/], // Latin script
    words: ["the", "is", "are", "this", "that", "image", "in", "with", "for", "and"]
  },
  "es-ES": {
    ranges: [/^[A-Za-z\s.,!?'-]+$/],
    words: ["hola", "gracias", "sobre", "esta", "imagen", "en", "con", "para", "es", "son"]
  },
  "de-DE": {
    ranges: [/^[A-Za-z\s.,!?'-]+$/],
    words: ["hallo", "danke", "über", "dieses", "bild", "in", "mit", "für", "ist", "sind"]
  },
  "ja-JP": {
    ranges: [/[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FAF]/], // Hiragana, Katakana, Kanji
    words: ["こんにちは", "ありがとう", "この", "画像", "に", "で", "を", "は", "です"]
  },
  "ko-KR": {
    ranges: [/[\uAC00-\uD7AF]/], // Hangul
    words: ["안녕하세요", "감사합니다", "이", "이미지", "에", "에서", "를", "은", "입니다"]
  },
  "zh-CN": {
    ranges: [/[\u4E00-\u9FFF]/], // Chinese characters
    words: ["你好", "谢谢", "这个", "图像", "在", "中", "的", "是"]
  },
  "ar-SA": {
    ranges: [/[\u0600-\u06FF]/], // Arabic script
    words: ["مرحبا", "شكرا", "هذه", "صورة", "في", "مع", "ل", "هو", "هي"]
  },
};

/**
 * Detects if the response matches the expected language
 * @param text The response text to check
 * @param expectedLang The expected language code (e.g., "hi-IN")
 * @returns true if language matches, false if mismatch detected
 */
export function detectLanguageMatch(text: string, expectedLang: string): boolean {
  if (!text || !expectedLang) return true; // Default to match if we can't check

  const pattern = LANGUAGE_PATTERNS[expectedLang];
  if (!pattern) {
    // For languages without patterns, assume match (fallback)
    return true;
  }

  // Check character ranges
  let matchingChars = 0;
  let totalChars = 0;

  for (const char of text) {
    if (char.trim()) {
      totalChars++;
      for (const range of pattern.ranges) {
        if (range.test(char)) {
          matchingChars++;
          break;
        }
      }
    }
  }

  // If we have enough characters, check percentage
  if (totalChars > 10) {
    const matchPercentage = matchingChars / totalChars;
    // If less than 30% matches expected script, likely wrong language
    if (matchPercentage < 0.3) {
      return false;
    }
  }

  // Check for common words from wrong language (French words in Hindi response, etc.)
  const lowerText = text.toLowerCase();
  const wrongLanguageWords: string[] = [];

  // Check for French words if expecting Hindi
  if (expectedLang === "hi-IN") {
    const frenchWords = LANGUAGE_PATTERNS["fr-FR"]?.words || [];
    for (const word of frenchWords) {
      if (lowerText.includes(word)) {
        wrongLanguageWords.push(word);
      }
    }
  }

  // Check for English words if expecting non-English
  if (expectedLang !== "en-US" && expectedLang !== "en-GB") {
    const englishWords = LANGUAGE_PATTERNS["en-US"]?.words || [];
    for (const word of englishWords) {
      // Only flag if it's a standalone word, not part of another word
      const regex = new RegExp(`\\b${word}\\b`, "i");
      if (regex.test(lowerText) && !pattern.words.some(pw => lowerText.includes(pw))) {
        wrongLanguageWords.push(word);
      }
    }
  }

  // If we found multiple wrong-language words, it's a mismatch
  if (wrongLanguageWords.length >= 2) {
    return false;
  }

  // Check for expected language words
  let expectedWordCount = 0;
  for (const word of pattern.words) {
    if (lowerText.includes(word)) {
      expectedWordCount++;
    }
  }

  // If we found expected words, likely correct
  if (expectedWordCount >= 2) {
    return true;
  }

  // Default: if we have matching characters, assume match
  return matchingChars > 0 || totalChars < 10;
}

/**
 * Get fallback error message in the requested language
 */
export function getFallbackMessage(langCode: string): string {
  const fallbacks: Record<string, string> = {
    "hi-IN": "माफ़ कीजिए, जवाब हिंदी में नहीं आया। कृपया दोबारा प्रयास करें।",
    "te-IN": "క్షమించండి, సమాధానం తెలుగులో రాలేదు. దయచేసి మళ్లీ ప్రయత్నించండి.",
    "ta-IN": "மன்னிக்கவும், பதில் தமிழில் வரவில்லை. தயவுசெய்து மீண்டும் முயற்சிக்கவும்.",
    "fr-FR": "Désolé, la réponse n'est pas venue en français. Veuillez réessayer.",
    "en-US": "Sorry, the response did not come in English. Please try again.",
    "en-GB": "Sorry, the response did not come in English. Please try again.",
    "es-ES": "Lo siento, la respuesta no llegó en español. Por favor, inténtalo de nuevo.",
    "es-MX": "Lo siento, la respuesta no llegó en español. Por favor, inténtalo de nuevo.",
    "de-DE": "Entschuldigung, die Antwort kam nicht auf Deutsch. Bitte versuchen Sie es erneut.",
    "it-IT": "Scusa, la risposta non è arrivata in italiano. Per favore riprova.",
    "pt-BR": "Desculpe, a resposta não veio em português. Por favor, tente novamente.",
    "pt-PT": "Desculpe, a resposta não veio em português. Por favor, tente novamente.",
    "ru-RU": "Извините, ответ не пришел на русском языке. Пожалуйста, попробуйте снова.",
    "ja-JP": "申し訳ございませんが、回答が日本語で返ってきませんでした。もう一度お試しください。",
    "ko-KR": "죄송합니다. 응답이 한국어로 오지 않았습니다. 다시 시도해 주세요.",
    "zh-CN": "抱歉，回复不是中文。请重试。",
    "zh-TW": "抱歉，回覆不是中文。請重試。",
    "ar-SA": "عذراً، لم تأت الإجابة بالعربية. يرجى المحاولة مرة أخرى.",
    "bn-IN": "দুঃখিত, উত্তর বাংলায় আসেনি। অনুগ্রহ করে আবার চেষ্টা করুন।",
    "mr-IN": "क्षमस्व, उत्तर मराठीत आले नाही. कृपया पुन्हा प्रयत्न करा.",
    "gu-IN": "માફ કરશો, જવાબ ગુજરાતીમાં આવ્યો નથી. કૃપા કરીને ફરી પ્રયાસ કરો.",
    "kn-IN": "ಕ್ಷಮಿಸಿ, ಉತ್ತರವು ಕನ್ನಡದಲ್ಲಿ ಬಂದಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
    "ml-IN": "ക്ഷമിക്കണം, ഉത്തരം മലയാളത്തിൽ വന്നില്ല. ദയവായി വീണ്ടും ശ്രമിക്കുക.",
    "th-TH": "ขออภัย คำตอบไม่ได้มาเป็นภาษาไทย กรุณาลองอีกครั้ง",
    "vi-VN": "Xin lỗi, phản hồi không đến bằng tiếng Việt. Vui lòng thử lại.",
    "nl-NL": "Sorry, het antwoord kwam niet in het Nederlands. Probeer het opnieuw.",
    "pl-PL": "Przepraszam, odpowiedź nie przyszła po polsku. Proszę spróbować ponownie.",
    "tr-TR": "Üzgünüm, yanıt Türkçe gelmedi. Lütfen tekrar deneyin.",
  };

  return fallbacks[langCode] || fallbacks["en-US"];
}
