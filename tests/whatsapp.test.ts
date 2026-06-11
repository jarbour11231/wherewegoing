import { describe, expect, it } from "vitest";
import { parseExport, precededByQuery } from "../supabase/functions/_shared/whatsapp.ts";

const IOS = `[1/12/26, 18:04:02] Maya: anyone know a good thai spot?
[1/12/26, 18:07:19] Dev: Lan Larb on Mott St is incredible
this is a second line of Dev's message
[1/12/26, 18:10:12] Dev: <Media omitted>
[1/12/26, 18:11:48] Maya: lol`;

const ANDROID = `1/12/26, 18:04 - Maya: hey
1/12/26, 18:05 - Sam: Saffron is great`;

describe("whatsapp parser", () => {
  it("parses iOS format and joins multi-line messages", () => {
    const msgs = parseExport(IOS);
    expect(msgs[0]).toMatchObject({ sender: "Maya" });
    expect(msgs[1].sender).toBe("Dev");
    expect(msgs[1].text).toContain("second line");
  });

  it("drops media placeholders", () => {
    const msgs = parseExport(IOS);
    expect(msgs.some((m) => /Media omitted/i.test(m.text))).toBe(false);
  });

  it("parses Android dash format", () => {
    const msgs = parseExport(ANDROID);
    expect(msgs).toHaveLength(2);
    expect(msgs[1].text).toBe("Saffron is great");
  });

  it("detects when a message answers an earlier question", () => {
    const msgs = parseExport(IOS);
    // msgs[0] is a question, msgs[1] is the answer.
    expect(precededByQuery(msgs, 1)).toBe(true);
    expect(precededByQuery(msgs, 0)).toBe(false);
  });
});
