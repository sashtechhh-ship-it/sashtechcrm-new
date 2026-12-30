import { describe, expect, it } from "vitest";
import { applyStyle, hasStyle, hasStyledText, toPlain, toggleHeading, toggleList, toggleStyle } from "@/social/lib/text-format";
import { countChars } from "@/social/lib/platforms/rules";

describe("post formatting (Unicode styled letters)", () => {
  it("makes text bold, italic, monospace and back", () => {
    expect(applyStyle("Hello 2026", "bold")).toBe("𝗛𝗲𝗹𝗹𝗼 𝟮𝟬𝟮𝟲");
    expect(applyStyle("Hi", "italic")).toBe("𝘏𝘪");
    expect(applyStyle("Hi", "boldItalic")).toBe("𝙃𝙞");
    expect(applyStyle("ab", "mono")).toBe("𝚊𝚋");
    expect(toPlain("𝗛𝗲𝗹𝗹𝗼 𝟮𝟬𝟮𝟲")).toBe("Hello 2026");
  });

  it("toggles: pressing Bold on bold text removes it", () => {
    const bold = toggleStyle("Sale today", "bold");
    expect(hasStyle(bold, "bold")).toBe(true);
    expect(toggleStyle(bold, "bold")).toBe("Sale today");
  });

  it("switches style instead of stacking (bold → italic)", () => {
    expect(toggleStyle(applyStyle("Hi", "bold"), "italic")).toBe("𝘏𝘪");
  });

  it("underline and strikethrough use combining marks, not on spaces", () => {
    expect(applyStyle("a b", "strike")).toBe("a̶ b̶");
    expect(toPlain(applyStyle("a b", "underline"))).toBe("a b");
  });

  it("never styles hashtags, mentions or links (they'd stop working)", () => {
    const out = applyStyle("Big sale #summer with @acme at https://acme.test/x", "bold");
    expect(out).toContain("#summer");
    expect(out).toContain("@acme");
    expect(out).toContain("https://acme.test/x");
    expect(out.startsWith("𝗕𝗶𝗴")).toBe(true);
  });

  it("keeps emoji and accented letters as they are", () => {
    expect(applyStyle("Café ☕", "bold")).toBe("𝗖𝗮𝗳é ☕");
  });

  it("makes H1 (bold capitals) and H2 (bold serif) headings, and toggles back", () => {
    expect(toggleHeading("New menu", 1)).toBe("𝗡𝗘𝗪 𝗠𝗘𝗡𝗨");
    expect(toggleHeading("New menu", 2)).toBe("𝐍𝐞𝐰 𝐦𝐞𝐧𝐮");
    expect(toggleHeading("𝐍𝐞𝐰 𝐦𝐞𝐧𝐮", 2)).toBe("New menu");
  });

  it("creates and removes bulleted and numbered lists", () => {
    expect(toggleList("one\ntwo", "bullet")).toBe("• one\n• two");
    expect(toggleList("• one\n• two", "bullet")).toBe("one\ntwo");
    expect(toggleList("one\n\ntwo", "number")).toBe("1. one\n\n2. two");
    expect(toggleList("1. one\n2. two", "number")).toBe("one\ntwo");
  });

  it("detects styled text, and counts styled letters as 2 characters (conservative)", () => {
    expect(hasStyledText("plain")).toBe(false);
    expect(hasStyledText(applyStyle("x", "bold"))).toBe(true);
    expect(countChars("FACEBOOK", applyStyle("ab", "bold"))).toBe(4);
  });
});
