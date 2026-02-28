import { Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType } from "docx";
import { saveAs } from "file-saver";
import jsPDF from "jspdf";
import html2canvas from "html2canvas";

export interface Message {
  id: string;
  role: "system" | "user" | "bot";
  content: string;
  timestamp: Date;
}

export interface ExportMeta {
  fileName?: string;
  mode?: string;
  outputLang?: string;
  voiceLang?: string;
  exportDate: Date;
}

// Strip markdown for plain text exports
export function stripMarkdown(text: string): string {
  return text
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/\*(.*?)\*/g, "$1")
    .replace(/__(.*?)__/g, "$1")
    .replace(/_(.*?)_/g, "$1")
    .replace(/`(.*?)`/g, "$1")
    .replace(/```[\s\S]*?```/g, "")
    .replace(/#{1,6}\s/g, "")
    .replace(/^\s*[-*+]\s/gm, "• ")
    .replace(/^\s*\d+\.\s/gm, "")
    .replace(/>\s/g, "")
    .replace(/\[([^\]]+)\]\([^\)]+\)/g, "$1")
    .trim();
}

// Get language name from code
export function getLanguageName(code: string, languages: Array<{ code: string; name: string }>): string {
  return languages.find(l => l.code === code)?.name || code;
}

// Export as TXT
export function exportTxt(
  messages: Message[],
  meta: ExportMeta,
  languages: Array<{ code: string; name: string }>
): void {
  const lines: string[] = [];
  
  lines.push("=".repeat(60));
  lines.push("VisionTalk Conversation Export");
  lines.push("=".repeat(60));
  lines.push(`Export Date: ${meta.exportDate.toLocaleString()}`);
  if (meta.mode) lines.push(`Mode: ${meta.mode}`);
  if (meta.outputLang) {
    lines.push(`Output Language: ${getLanguageName(meta.outputLang, languages)}`);
  }
  if (meta.voiceLang) {
    lines.push(`Voice Output Language: ${getLanguageName(meta.voiceLang, languages)}`);
  }
  if (meta.fileName) lines.push(`Image: ${meta.fileName}`);
  lines.push("=".repeat(60));
  lines.push("");

  messages.forEach(m => {
    const role = m.role === "user" ? "YOU" : m.role === "bot" ? "BOT" : "SYSTEM";
    const time = m.timestamp.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const date = m.timestamp.toLocaleDateString();
    const content = stripMarkdown(m.content);
    lines.push(`[${date} ${time}] ${role}:`);
    lines.push(content);
    lines.push("");
  });

  const text = lines.join("\n");
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const sanitized = (meta.fileName || "visiontalk-chat").replace(/[^a-z0-9]/gi, "_").toLowerCase();
  saveAs(blob, `${sanitized}.txt`);
}

// Export as PDF with Unicode support
export async function exportPdf(
  messages: Message[],
  meta: ExportMeta,
  languages: Array<{ code: string; name: string }>
): Promise<void> {
  // Create a hidden container for export
  const exportContainer = document.createElement("div");
  exportContainer.id = "visiontalk-export-container";
  exportContainer.style.position = "absolute";
  exportContainer.style.left = "-9999px";
  exportContainer.style.width = "800px";
  exportContainer.style.padding = "40px";
  exportContainer.style.backgroundColor = "#ffffff";
  exportContainer.style.color = "#000000";
  exportContainer.style.fontFamily = "Arial, 'Noto Sans', 'DejaVu Sans', sans-serif";
  exportContainer.style.fontSize = "14px";
  exportContainer.style.lineHeight = "1.6";
  exportContainer.style.direction = "ltr";

  // Build HTML content with proper Unicode support
  let html = `
    <div style="margin-bottom: 30px;">
      <h1 style="font-size: 24px; font-weight: bold; margin-bottom: 10px; text-align: center;">VisionTalk Conversation Export</h1>
      <div style="font-size: 12px; color: #666; text-align: center; margin-bottom: 20px;">
        <div>Export Date: ${meta.exportDate.toLocaleString()}</div>
        ${meta.mode ? `<div>Mode: ${meta.mode}</div>` : ""}
        ${meta.outputLang ? `<div><strong>Output Language:</strong> ${getLanguageName(meta.outputLang, languages)}</div>` : ""}
        ${meta.voiceLang ? `<div><strong>Voice Output Language:</strong> ${getLanguageName(meta.voiceLang, languages)}</div>` : ""}
        ${meta.fileName ? `<div>Image: ${meta.fileName}</div>` : ""}
        <div style="margin-top: 8px; padding: 8px; background: #f0f0f0; border-radius: 4px; font-size: 11px;">
          <strong>Note:</strong> Messages are displayed in the language the bot actually responded with. 
          ${meta.outputLang ? `Selected language: ${getLanguageName(meta.outputLang, languages)}` : ""}
        </div>
      </div>
      <hr style="border: none; border-top: 2px solid #ccc; margin: 20px 0;">
    </div>
  `;

  messages.forEach(m => {
    const role = m.role === "user" ? "YOU" : m.role === "bot" ? "BOT" : "SYSTEM";
    const time = m.timestamp.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const date = m.timestamp.toLocaleDateString();
    // Don't strip markdown for PDF - preserve original content for Unicode
    const content = m.content.replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>")
      .replace(/\*(.*?)\*/g, "<em>$1</em>")
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\n/g, "<br>");
    
    const roleColor = m.role === "user" ? "#3b82f6" : m.role === "bot" ? "#10b981" : "#6b7280";
    
    html += `
      <div style="margin-bottom: 20px; padding: 15px; border-left: 4px solid ${roleColor}; background: #f9fafb;">
        <div style="font-weight: bold; color: ${roleColor}; margin-bottom: 8px; font-size: 12px;">
          [${date} ${time}] ${role}:
        </div>
        <div style="white-space: pre-wrap; word-wrap: break-word; unicode-bidi: embed;">${content}</div>
      </div>
    `;
  });

  exportContainer.innerHTML = html;
  document.body.appendChild(exportContainer);

  try {
    // Render to canvas with high quality
    const canvas = await html2canvas(exportContainer, {
      scale: 2,
      useCORS: true,
      logging: false,
      backgroundColor: "#ffffff",
      allowTaint: true,
    });

    // Remove container
    document.body.removeChild(exportContainer);

    // Create PDF from canvas
    const imgData = canvas.toDataURL("image/png", 1.0);
    const pdf = new jsPDF("p", "mm", "a4");
    const pdfWidth = pdf.internal.pageSize.getWidth();
    const pdfHeight = pdf.internal.pageSize.getHeight();
    const imgWidth = canvas.width;
    const imgHeight = canvas.height;
    const ratio = pdfWidth / imgWidth;
    const imgScaledHeight = imgHeight * ratio;

    // Calculate pages needed
    let heightLeft = imgScaledHeight;
    let position = 0;

    // Add first page
    pdf.addImage(imgData, "PNG", 0, position, pdfWidth, imgScaledHeight);
    heightLeft -= pdfHeight;

    // Add additional pages if needed
    while (heightLeft > 0) {
      position = heightLeft - imgScaledHeight;
      pdf.addPage();
      pdf.addImage(imgData, "PNG", 0, position, pdfWidth, imgScaledHeight);
      heightLeft -= pdfHeight;
    }

    const sanitized = (meta.fileName || "visiontalk-chat").replace(/[^a-z0-9]/gi, "_").toLowerCase();
    pdf.save(`${sanitized}.pdf`);
  } catch (error) {
    document.body.removeChild(exportContainer);
    console.error("PDF export error:", error);
    throw error;
  }
}

// Export as DOCX
export async function exportDocx(
  messages: Message[],
  meta: ExportMeta,
  languages: Array<{ code: string; name: string }>
): Promise<void> {
  const children: (Paragraph | any)[] = [];

  // Title
  children.push(
    new Paragraph({
      text: "VisionTalk Conversation Export",
      heading: HeadingLevel.HEADING_1,
      alignment: AlignmentType.CENTER,
    })
  );

  children.push(new Paragraph({ text: "" })); // Spacing

  // Meta information
  const metaLines = [
    `Export Date: ${meta.exportDate.toLocaleString()}`,
    meta.mode ? `Mode: ${meta.mode}` : null,
    meta.outputLang ? `Output Language: ${getLanguageName(meta.outputLang, languages)}` : null,
    meta.voiceLang ? `Voice Output Language: ${getLanguageName(meta.voiceLang, languages)}` : null,
    meta.fileName ? `Image: ${meta.fileName}` : null,
  ].filter(Boolean);

  metaLines.forEach(line => {
    children.push(
      new Paragraph({
        children: [new TextRun({ text: line as string, size: 22 })],
        spacing: { after: 100 },
      })
    );
  });

  children.push(new Paragraph({ text: "" })); // Spacing

  // Messages
  messages.forEach(m => {
    const role = m.role === "user" ? "YOU" : m.role === "bot" ? "BOT" : "SYSTEM";
    const time = m.timestamp.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const date = m.timestamp.toLocaleDateString();
    const content = stripMarkdown(m.content);

    // Role header
    children.push(
      new Paragraph({
        children: [
          new TextRun({
            text: `[${date} ${time}] ${role}:`,
            bold: true,
            size: 24,
          }),
        ],
        spacing: { after: 200 },
      })
    );

    // Content - preserve original for Unicode support, split by lines
    // Don't strip markdown completely - preserve structure
    const contentLines = m.content.split("\n");
    contentLines.forEach(line => {
      if (line.trim()) {
        // Remove markdown but preserve text
        const cleanLine = line
          .replace(/\*\*(.*?)\*\*/g, "$1")
          .replace(/\*(.*?)\*/g, "$1")
          .replace(/`([^`]+)`/g, "$1")
          .replace(/#{1,6}\s/g, "")
          .trim();
        
        if (cleanLine) {
          children.push(
            new Paragraph({
              children: [new TextRun({ text: cleanLine, size: 22 })],
              spacing: { after: 100 },
            })
          );
        }
      }
    });

    children.push(new Paragraph({ text: "" })); // Spacing between messages
  });

  const doc = new Document({
    sections: [
      {
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const sanitized = (meta.fileName || "visiontalk-chat").replace(/[^a-z0-9]/gi, "_").toLowerCase();
  saveAs(blob, `${sanitized}.docx`);
}

// Export as JSON
export function exportJson(
  messages: Message[],
  meta: ExportMeta,
  languages: Array<{ code: string; name: string }>
): void {
  const data = {
    meta: {
      exportDate: meta.exportDate.toISOString(),
      mode: meta.mode,
      outputLanguage: meta.outputLang ? getLanguageName(meta.outputLang, languages) : undefined,
      voiceLanguage: meta.voiceLang ? getLanguageName(meta.voiceLang, languages) : undefined,
      imageFileName: meta.fileName,
    },
    messages: messages.map(m => ({
      id: m.id,
      role: m.role,
      content: m.content,
      timestamp: m.timestamp.toISOString(),
    })),
  };

  const json = JSON.stringify(data, null, 2);
  const blob = new Blob([json], { type: "application/json;charset=utf-8" });
  const sanitized = (meta.fileName || "visiontalk-chat").replace(/[^a-z0-9]/gi, "_").toLowerCase();
  saveAs(blob, `${sanitized}.json`);
}
