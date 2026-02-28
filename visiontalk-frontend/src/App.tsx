import React from "react";
import VisionTalkPage from "./pages/VisionTalkPage";
import { ConversationSettingsProvider } from "./contexts/ConversationSettingsContext";

export default function App() {
  return (
    <ConversationSettingsProvider>
      <VisionTalkPage />
    </ConversationSettingsProvider>
  );
}
