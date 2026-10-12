"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { createPortal } from "react-dom";

export type SearchOption = { value: string; label: string };

/**
 * Product/category/customer picker — v6. ONE box, full size, no pill.
 *
 *   • Closed: the box shows the chosen name, full width, easy to read —
 *     exactly like the old <select>.
 *   • Click it (something already chosen) -> the box CLEARS ITSELF and the
 *     full list opens. No deleting the old name by hand — just click and
 *     type. Clicking away without picking keeps the old choice.
 *   • Type "t"            -> words starting with T.
 *   • Type "t" again/again-> walks the T-words one by one and cycles back
 *     to the first (the box keeps showing just "t", never "ttt").
 *   • Then "a" ("ta")     -> T-A words first, then words with "ta" in the
 *     MIDDLE or END.
 *   • "n" where nothing starts with N -> straight to N-anywhere matches.
 *     If truly nothing matches: one hint line + the full list again —
 *     never an empty box, never an error.
 *   • "Choose…" / "All" (the blank row on top) clears the choice.
 *   • Keyboard: Tab takes the highlighted word AND jumps to the next field
 *     (only when you actually typed or arrowed — Tabbing through never
 *     changes a value); Enter takes it and closes; ↓/↑ walk and cycle;
 *     Alt+↓ opens/closes; Home/End/PgUp/PgDn jump; Esc closes unchanged.
 *   • The list floats on top of tables (portal), follows the field when
 *     the page scrolls, and on phones has finger-sized rows.
 *   • Same value/onChange contract as a <select> — callers unchanged.
 */
export default function SearchableSelect({
  value,
  options,
  onChange,
  placeholder = "Select…",
  className = "",
  disabled = false,
  keepOrder = false,
}: {
  value: string;
  options: SearchOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  /** keep the caller's order instead of alphabetical (e.g. own-factory first) */
  keepOrder?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [hi, setHi] = useState(0);
  const [rect, setRect] = useState<{
    top: number;
    bottom: number;
    left: number;
    width: number;
    above: boolean;
    maxH: number;
  } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const typedRef = useRef(""); // mirror for event handlers
  const touchedRef = useRef(false); // did the user type/walk since opening?

  const selected = options.find((o) => o.value === value) ?? null;

  const sorted = useMemo(() => {
    const base = keepOrder
      ? [...options]
      : [...options].sort((a, b) => a.label.localeCompare(b.label));
    // the blank choice ("Choose…" / "All") sits on top, like a native select
    const blanks = base.filter((o) => o.value === "");
    const rest = base.filter((o) => o.value !== "");
    return [...blanks, ...rest];
  }, [options, keepOrder]);

  const filtered = useMemo(() => {
    const q = typed.trim().toLowerCase();
    if (!q) return sorted;
    const lower = sorted.map((o) => ({ opt: o, lab: o.label.toLowerCase() }));
    const starts = lower.filter((x) => x.lab.startsWith(q)).map((x) => x.opt);
    const rest = lower
      .filter((x) => !x.lab.startsWith(q) && x.lab.includes(q))
      .map((x) => x.opt);
    return [...starts, ...rest];
  }, [sorted, typed]);

  // never a dead end: if the letters match nothing, show everything again
  const shown = filtered.length > 0 ? filtered : sorted;
  const noMatch = typed.trim() !== "" && filtered.length === 0;

  function updateTyped(v: string) {
    typedRef.current = v;
    setTyped(v);
  }

  /** Re-anchor the list under the field. Safe to call any time. */
  function place() {
    const el = inputRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const below = window.innerHeight - r.bottom;
    const above = !(below > 240);
    setRect({
      // real anchors for BOTH directions (the old placeholder -1 made an
      // upward list render fully off-screen — the "line 4 onwards" bug)
      top: above ? 0 : r.bottom + 3,
      bottom: above ? window.innerHeight - r.top + 3 : 0,
      left: r.left,
      width: Math.max(r.width, 220),
      above,
      maxH: Math.max(140, Math.min(320, (above ? r.top : below) - 12)),
    });
  }

  function close() {
    setOpen(false);
    updateTyped("");
    setRect(null);
  }

  function openList() {
    if (disabled) return;
    place();
    updateTyped(""); // the old name clears itself — no manual deleting
    touchedRef.current = false; // plain Tab-through must not pick anything
    setHi(
      Math.max(
        0,
        sorted.findIndex((o) => o.value === value),
      ),
    );
    setOpen(true);
  }

  // the list FOLLOWS its field: page/table scroll re-anchors it (the list's
  // own scrollbar is exempt)
  useEffect(() => {
    if (!open) return;
    function onScroll(e: Event) {
      if (listRef.current && e.target === listRef.current) return;
      place();
    }
    function onResize() {
      place();
    }
    document.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
    };
  }, [open]);

  // click anywhere outside (field OR list) closes — old choice kept
  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      const t = e.target as Node;
      if (
        !listRef.current?.contains(t) &&
        inputRef.current &&
        !inputRef.current.contains(t as Node)
      ) {
        close();
      }
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  // keep the highlighted row visible while walking
  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.children[hi] as HTMLElement | undefined;
    el?.scrollIntoView({ block: "nearest" });
  }, [hi, open]);

  // options changed (e.g. another category picked) -> restart the walk
  useEffect(() => {
    setHi(0);
  }, [sorted]);

  function pick(o: SearchOption) {
    onChange(o.value);
    close();
    inputRef.current?.blur();
  }

  /** Tab path: take the match but let the browser move focus on naturally. */
  function pickAndTab(o: SearchOption) {
    onChange(o.value);
    close();
  }

  function handleChange(v: string) {
    const prev = typedRef.current;
    // SAME LETTER pressed again -> native type-ahead: walk that letter's
    // words one by one and wrap. The box keeps showing the single letter.
    if (prev !== "" && v === prev + prev.slice(-1)) {
      const L = prev.toLowerCase();
      const startsList = shown.filter((o) =>
        o.label.toLowerCase().startsWith(L),
      );
      const cycleList = startsList.length > 0 ? startsList : shown;
      if (cycleList.length > 0) {
        const cur = shown[hi]?.value;
        const at = cycleList.findIndex((o) => o.value === cur);
        const next = cycleList[(at + 1) % cycleList.length];
        const ni = shown.findIndex((o) => o.value === next.value);
        if (ni >= 0) setHi(ni);
      }
      if (!open) {
        place();
        setOpen(true);
      }
      return; // typed stays the same — the extra letter is "swallowed"
    }
    touchedRef.current = true;
    updateTyped(v);
    setHi(0);
    if (!open) {
      place();
      setOpen(true);
    }
  }

  const listWidth = rect
    ? Math.min(Math.max(rect.width, 220), window.innerWidth - 12)
    : 220;
  const listLeft = rect
    ? Math.min(rect.left, window.innerWidth - listWidth - 6)
    : 0;
  const listStyle: CSSProperties = rect
    ? rect.above
      ? {
          position: "fixed",
          bottom: rect.bottom,
          left: listLeft,
          width: listWidth,
        }
      : { position: "fixed", top: rect.top, left: listLeft, width: listWidth }
    : {};

  return (
    <>
      <input
        ref={inputRef}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-autocomplete="list"
        disabled={disabled}
        autoComplete="off"
        className={className}
        // closed -> the chosen name, full size. Open -> empty, ready to type.
        value={open ? typed : (selected?.label ?? "")}
        placeholder={open && selected ? "Type to change…" : placeholder}
        onMouseDown={() => {
          // every click recomputes and (re)opens — a dead state is impossible
          if (open) close();
          else openList();
        }}
        onChange={(e) => handleChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && e.altKey) {
            e.preventDefault();
            if (open) close();
            else openList();
          } else if (e.key === "ArrowDown") {
            e.preventDefault();
            touchedRef.current = true;
            if (!open) openList();
            else if (shown.length) setHi((h) => (h + 1) % shown.length);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            if (open && shown.length) {
              touchedRef.current = true;
              setHi((h) => (h - 1 + shown.length) % shown.length);
            }
          } else if (e.key === "Home" && open) {
            e.preventDefault();
            setHi(0);
          } else if (e.key === "End" && open) {
            e.preventDefault();
            setHi(Math.max(0, shown.length - 1));
          } else if (e.key === "PageDown" && open) {
            e.preventDefault();
            setHi((h) => Math.min(h + 10, Math.max(0, shown.length - 1)));
          } else if (e.key === "PageUp" && open) {
            e.preventDefault();
            setHi((h) => Math.max(h - 10, 0));
          } else if (e.key === "Enter") {
            if (open && shown[hi]) {
              e.preventDefault(); // never submit the surrounding form
              pick(shown[hi]);
            }
          } else if (e.key === "Tab") {
            // Tab = take the highlighted word AND jump to the next field —
            // but ONLY if the user typed or arrowed (otherwise a plain
            // Tab-through would silently change the value).
            if (open && touchedRef.current && shown[hi]) {
              pickAndTab(shown[hi]);
              // no preventDefault: focus moves on as usual
            }
          } else if (e.key === "Escape") {
            close();
          }
        }}
      />

      {open &&
        rect &&
        createPortal(
          <div style={listStyle} className="no-print fixed z-[60]">
            {noMatch && (
              <div className="rounded-t-md border border-b-border border-border bg-bg px-3 py-1.5 text-[11px] text-ink-subtle">
                No match for “{typed.trim()}” — showing all
              </div>
            )}
            <ul
              ref={listRef}
              style={{ maxHeight: rect.maxH }}
              className={`overflow-auto rounded-md border border-border bg-surface py-1 shadow-lg ${
                noMatch ? "rounded-t-none" : ""
              }`}
            >
              {shown.map((o, i) => (
                <li
                  key={o.value || "(none)"}
                  onMouseDown={
                    (e) => e.preventDefault() /* keep focus so click lands */
                  }
                  onClick={() => pick(o)}
                  onMouseEnter={() => setHi(i)}
                  className={[
                    "cursor-pointer px-3 py-2 text-[14px] sm:py-1.5 sm:text-[13px]",
                    i === hi
                      ? "bg-brand-soft text-brand"
                      : "text-ink hover:bg-bg",
                    o.value === value ? "font-medium" : "",
                  ].join(" ")}
                >
                  {o.label}
                </li>
              ))}
            </ul>
          </div>,
          document.body,
        )}
    </>
  );
}
