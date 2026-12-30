"use client";

import { useRef } from "react";
import { Bold, Code, Eraser, Italic, List, ListOrdered, Smile, Strikethrough, Underline } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/social/lib/utils";
import { Menu, MenuContent, MenuTrigger } from "@/social/components/ui/dropdown";
import { hasStyledText, toPlain, toggleHeading, toggleList, toggleStyle, type ListKind, type TextStyle } from "@/social/lib/text-format";

const EMOJI = "😀 😂 😍 🥰 😎 🤩 😉 🙌 👏 👍 🙏 💪 🔥 ✨ 🎉 🎁 ❤️ 💯 ✅ ⭐ 📣 📢 🚀 💡 📌 📍 📅 ⏰ 🛒 💰 🏷️ 🆕 ☕ 🍰 🍕 🌿 🌸 ☀️ 🌍 👉 👇 ➡️ ✔️ ❗ ❓".split(" ");

type Props = {
  value: string;
  onChange: (v: string) => void;
  ariaLabel: string;
  placeholder?: string;
  className?: string;
  compact?: boolean;
};

/**
 * Text box with a formatting toolbar. Social platforms only accept plain text,
 * so formatting uses Unicode styled letters (𝗯𝗼𝗹𝗱, 𝘪𝘵𝘢𝘭𝘪𝘤…): what you see here is
 * exactly what gets posted. Select text, then press a button (or Ctrl+B/I/U).
 */
export function RichTextEditor({ value, onChange, ariaLabel, placeholder, className, compact }: Props) {
  const ref = useRef<HTMLTextAreaElement>(null);

  /** Replace [start,end) with `text`, then re-select the changed part. */
  function replace(start: number, end: number, text: string) {
    onChange(value.slice(0, start) + text + value.slice(end));
    requestAnimationFrame(() => {
      const el = ref.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(start, start + text.length);
    });
  }

  /** The selected text; with nothing selected, the word at the cursor. */
  function selectionOrWord(): [number, number] | null {
    const el = ref.current;
    if (!el) return null;
    let { selectionStart: s, selectionEnd: e } = el;
    if (s === e) {
      while (s > 0 && !/\s/.test(value[s - 1])) s--;
      while (e < value.length && !/\s/.test(value[e])) e++;
    }
    return s === e ? null : [s, e];
  }

  /** Whole lines covered by the selection. */
  function selectedLines(): [number, number] {
    const el = ref.current!;
    const s = value.lastIndexOf("\n", el.selectionStart - 1) + 1;
    const nl = value.indexOf("\n", el.selectionEnd);
    return [s, nl === -1 ? value.length : nl];
  }

  function style(st: TextStyle) {
    const r = selectionOrWord();
    if (!r) return toast.message("Select some text first, then press the button.");
    replace(r[0], r[1], toggleStyle(value.slice(r[0], r[1]), st));
  }
  function heading(level: 1 | 2) {
    const [s, e] = selectedLines();
    if (!value.slice(s, e).trim()) return toast.message("Type the heading text first, then press H1 or H2.");
    replace(s, e, value.slice(s, e).split("\n").map((l) => (l.trim() ? toggleHeading(l, level) : l)).join("\n"));
  }
  function list(kind: ListKind) {
    const [s, e] = selectedLines();
    replace(s, e, toggleList(value.slice(s, e), kind));
  }
  function clear() {
    const el = ref.current!;
    const [s, e] = el.selectionStart === el.selectionEnd ? [0, value.length] : [el.selectionStart, el.selectionEnd];
    replace(s, e, toPlain(value.slice(s, e)));
  }
  function insert(text: string) {
    const el = ref.current;
    const s = el?.selectionStart ?? value.length;
    const e = el?.selectionEnd ?? value.length;
    // Add a space before the emoji when it would otherwise stick to a word.
    if (s > 0 && /\S/.test(value[s - 1]) && !/\p{Extended_Pictographic}/u.test(value[s - 1])) text = " " + text;
    onChange(value.slice(0, s) + text + value.slice(e));
    requestAnimationFrame(() => {
      ref.current?.focus();
      ref.current?.setSelectionRange(s + text.length, s + text.length);
    });
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const k = e.key.toLowerCase();
    const map: Record<string, TextStyle> = { b: "bold", i: "italic", u: "underline" };
    if (map[k]) {
      e.preventDefault();
      style(map[k]);
    }
  }

  const btn = "inline-flex h-8 min-w-8 items-center justify-center rounded px-1.5 text-sm text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
  const tools: { label: string; onClick: () => void; icon: React.ReactNode; hideCompact?: boolean }[] = [
    { label: "Heading 1 (bold capitals)", onClick: () => heading(1), icon: <span className="text-xs font-bold">H1</span>, hideCompact: true },
    { label: "Heading 2", onClick: () => heading(2), icon: <span className="text-xs font-bold">H2</span>, hideCompact: true },
    { label: "Bold (Ctrl+B)", onClick: () => style("bold"), icon: <Bold className="h-4 w-4" /> },
    { label: "Italic (Ctrl+I)", onClick: () => style("italic"), icon: <Italic className="h-4 w-4" /> },
    { label: "Bold italic", onClick: () => style("boldItalic"), icon: <span className="text-xs font-bold italic">BI</span> },
    { label: "Underline (Ctrl+U)", onClick: () => style("underline"), icon: <Underline className="h-4 w-4" /> },
    { label: "Strikethrough", onClick: () => style("strike"), icon: <Strikethrough className="h-4 w-4" /> },
    { label: "Monospace", onClick: () => style("mono"), icon: <Code className="h-4 w-4" />, hideCompact: true },
    { label: "Bulleted list", onClick: () => list("bullet"), icon: <List className="h-4 w-4" />, hideCompact: true },
    { label: "Numbered list", onClick: () => list("number"), icon: <ListOrdered className="h-4 w-4" />, hideCompact: true },
  ];

  return (
    <div className={cn("overflow-hidden rounded-md border border-input bg-background focus-within:ring-2 focus-within:ring-ring", className)}>
      <div role="toolbar" aria-label={`${ariaLabel} formatting`} className="flex flex-wrap items-center gap-0.5 border-b bg-muted/40 px-1.5 py-1">
        {tools
          .filter((t) => !(compact && t.hideCompact))
          .map((t, i) => (
            <span key={t.label} className="contents">
              {(i === 2 || i === 8) && !compact && <span className="mx-1 h-5 w-px bg-border" aria-hidden />}
              <button type="button" className={btn} title={t.label} aria-label={t.label} onMouseDown={(e) => e.preventDefault()} onClick={t.onClick}>
                {t.icon}
              </button>
            </span>
          ))}
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        {/* modal={false}: pick several emoji, and clicking anywhere else still works */}
        <Menu modal={false}>
          <MenuTrigger className={btn} title="Emoji" aria-label="Insert emoji" onMouseDown={(e) => e.preventDefault()}>
            <Smile className="h-4 w-4" />
          </MenuTrigger>
          <MenuContent align="start" className="w-64 p-2">
            <p className="mb-1.5 px-1 text-xs text-muted-foreground">Click to add. Press Esc or click outside to close.</p>
            <div className="grid grid-cols-8 gap-1">
              {EMOJI.map((em) => (
                <button key={em} type="button" className="rounded p-1 text-lg hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => insert(em)} aria-label={`Insert ${em}`}>
                  {em}
                </button>
              ))}
            </div>
          </MenuContent>
        </Menu>
        <button type="button" className={btn} title="Clear formatting (selection, or everything if nothing is selected)" aria-label="Clear formatting" onMouseDown={(e) => e.preventDefault()} onClick={clear}>
          <Eraser className="h-4 w-4" />
        </button>
      </div>
      <textarea
        ref={ref}
        aria-label={ariaLabel}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        className={cn("block w-full resize-y border-0 bg-transparent px-3 py-2 text-[15px] leading-relaxed placeholder:text-muted-foreground focus:outline-none", compact ? "min-h-[80px]" : "min-h-[200px]")}
      />
      {hasStyledText(value) && (
        <p className="border-t bg-muted/30 px-3 py-1.5 text-xs text-muted-foreground">
          Styled letters work on all platforms but count as 2 characters, and screen readers read them less clearly: best for short emphasis and headings. Hashtags, @mentions and links are kept plain automatically.
        </p>
      )}
    </div>
  );
}
