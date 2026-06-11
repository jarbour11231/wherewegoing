// WhatsApp "Export Chat" .txt parser — pure & testable (Node + Deno).
// Handles both bracketed (iOS) and dash (Android) timestamp formats, multi-line
// messages, and media placeholders.

export interface ChatMessage {
  timestamp: string | null;
  sender: string;
  text: string;
}

// [1/12/26, 18:02:11] Maya: hi        (iOS)
const IOS_RE = /^\[(.+?)\]\s+([^:]+?):\s?([\s\S]*)$/;
// 1/12/26, 18:02 - Maya: hi           (Android)
const ANDROID_RE = /^(\d{1,2}\/\d{1,2}\/\d{2,4},\s*\d{1,2}:\d{2}(?::\d{2})?\s*(?:[AP]M)?)\s-\s([^:]+?):\s?([\s\S]*)$/;

const MEDIA_RE = /^(‎?<Media omitted>|image omitted|video omitted|sticker omitted|GIF omitted|audio omitted|\.{0,3}Media omitted)$/i;
// System lines we never want to classify.
const SYSTEM_RE = /(Messages and calls are end-to-end encrypted|created group|added you|changed the subject|changed this group|left$|joined using)/i;

function startsNewMessage(line: string): RegExpMatchArray | null {
  return line.match(IOS_RE) ?? line.match(ANDROID_RE);
}

export function parseExport(content: string): ChatMessage[] {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const messages: ChatMessage[] = [];
  let current: ChatMessage | null = null;

  for (const raw of lines) {
    const line = raw.replace(/‎/g, ""); // strip LTR marks WhatsApp injects
    const m = startsNewMessage(line);
    if (m) {
      if (current) messages.push(current);
      current = { timestamp: m[1].trim(), sender: m[2].trim(), text: m[3] ?? "" };
    } else if (current && line.length > 0) {
      current.text += "\n" + line; // continuation line of a multi-line message
    }
  }
  if (current) messages.push(current);

  return messages
    .map((msg) => ({ ...msg, text: msg.text.trim() }))
    .filter((msg) => msg.text.length > 0)
    .filter((msg) => !MEDIA_RE.test(msg.text))
    .filter((msg) => !SYSTEM_RE.test(msg.sender) && !SYSTEM_RE.test(msg.text));
}

// Does message at index `i` answer a question asked in the few messages before it?
const QUESTIONISH = /\?|\b(anyone know|any recs|recommend|suggestions?|where (can|should))\b/i;
export function precededByQuery(messages: ChatMessage[], i: number, lookback = 3): boolean {
  for (let j = Math.max(0, i - lookback); j < i; j++) {
    if (QUESTIONISH.test(messages[j].text)) return true;
  }
  return false;
}
