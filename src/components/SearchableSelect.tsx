"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

export type SearchOption = { value: string; label: string };

/**
 * A dropdown that behaves like the old <select> FIRST and a search box SECOND.
 *
 *   • Click / tap  -> the FULL list opens immediately, alphabetical, current
 *     choice highlighted. Nothing hidden behind typing.
 *   • Typing narrows: STARTS-with matches first, then contains-anywhere
 *     ("sin" finds Sintex AND Piping sin...). Same letter pressed again
 *     cycles that letter's matches one by one (t, t, t → …, wrapping).
 *   • Keyboard: type + Tab = take the match and jump to the next field;
 *     Enter picks and stays; ↓/↑ walk and cycle; Alt+↓ opens/closes;
 *     Home/End/PgUp/PgDn jump; Esc closes. Tabbing THROUGH a field no
 *     longer pops its list open — lists open on purpose, not on focus.
 *   • The list FOLLOWS its field: scrolling the page/table re-anchors it
 *     under the input instead of leaving it floating or cutting it off.
 *   • Re-opening is unconditional — click always recomputes position and
 *     shows the list, so the picker cannot get into a "dead" state.
 *   • Mouse unchanged; same value/onChange contract as a select.
 */
export default function SearchableSelect({
  value,
  options,
  onChange,
  placeholder = "Select…",
  className = "",
  disabled = false,
  emptyText = "No match",
  keepOrder = false,
}: {
  value: string;
  options: SearchOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  emptyText?: string;
  /** keep the caller's order instead of alphabetical (e.g. own-factory first) */
  keepOrder?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [hi, setHi] = useState(0);
  const [rect, setRect] = useState<{
    top: number;
    left: number;
    width: number;
    above: boolean;
  } | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const selected = options.find((o) => o.value === value) ?? null;

  const sorted = useMemo(
    () =>
      keepOrder
        ? options
        : [...options].sort((a, b) => a.label.localeCompare(b.label)),
    [options, keepOrder],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sorted;
    const lower = sorted.map((o) => ({ opt: o, lab: o.label.toLowerCase() }));
    const starts = lower.filter((x) => x.lab.startsWith(q)).map((x) => x.opt);
    const rest = lower
      .filter((x) => !x.lab.startsWith(q) && x.lab.includes(q))
      .map((x) => x.opt);
    return [...starts, ...rest];
  }, [sorted, query]);

  /** Re-anchor the list under the input. Safe to call any time. */
  function place() {
    const el = inputRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const below = window.innerHeight - r.bottom;
    setRect({
      top: below > 240 ? r.bottom + 3 : -1, // -1 = open upwards
      left: r.left,
      width: Math.max(r.width, 220),
      above: !(below > 240),
    });
  }

  function close() {
    setOpen(false);
    setQuery("");
    setRect(null);
  }

  function openList() {
    if (disabled) return;
    place();
    setQuery("");
    setHi(
      Math.max(
        0,
        sorted.findIndex((o) => o.value === value),
      ),
    );
    setOpen(true);
    // the current name stays visible but pre-selected, so the first letter
    // typed replaces it (like a native select's type-ahead). Guarded: only
    // select if this input really is the focused element right now.
    requestAnimationFrame(() => {
      if (inputRef.current && inputRef.current === document.activeElement) {
        inputRef.current.select();
      }
    });
  }

  // click anywhere outside (box OR list) closes
  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      const t = e.target as Node;
      if (!boxRef.current?.contains(t) && !listRef.current?.contains(t))
        close();
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  // the list FOLLOWS its field: any page/table scroll re-anchors it instead
  // of closing it (scrolling the list's own box is exempt)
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

  // keep the highlighted row visible while walking with the keyboard
  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.children[hi] as HTMLElement | undefined;
    el?.scrollIntoView({ block: "nearest" });
  }, [hi, open]);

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

  const listWidth = rect
    ? Math.min(Math.max(rect.width, 220), window.innerWidth - 12)
    : 220;
  const listLeft = rect
    ? Math.min(rect.left, window.innerWidth - listWidth - 6)
    : 0;
  const listStyle: React.CSSProperties = rect
    ? rect.above
      ? {
          position: "fixed",
          bottom: window.innerHeight - rect.top + 3,
          left: listLeft,
          width: listWidth,
        }
      : { position: "fixed", top: rect.top, left: listLeft, width: listWidth }
    : {};

  return (
    <div ref={boxRef} className="relative">
      <input
        ref={inputRef}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-autocomplete="list"
        disabled={disabled}
        autoComplete="off"
        className={className}
        // the chosen name NEVER disappears — typing only temporarily replaces it
        value={query !== "" ? query : (selected?.label ?? "")}
        placeholder={placeholder}
        // focus alone does NOT open the list any more — Tabbing through a
        // bill must not pop lists open at every field. Opening happens on
        // click, Alt+↓, ArrowDown, or typing.
        onFocus={() => {
          requestAnimationFrame(() => {
            if (
              inputRef.current &&
              inputRef.current === document.activeElement
            ) {
              inputRef.current.select();
            }
          });
        }}
        // ALWAYS (re)opens and re-anchors — never a dead state
        onMouseDown={() => {
          openList();
        }}
        onChange={(e) => {
          const v = e.target.value;
          // pressing the SAME letter again cycles through that letter's
          // matches one by one (t → t → t: Taroon, Titan, Trident, then
          // back to the top) — like a native dropdown's type-ahead
          if (/^(.)\1+$/u.test(v)) {
            const ch = v[0].toLowerCase();
            const starts = sorted.filter((o) =>
              o.label.toLowerCase().startsWith(ch),
            );
            if (starts.length > 0) {
              const at = starts.findIndex(
                (o) => o.value === filtered[hi]?.value,
              );
              setQuery(ch);
              setHi((at + 1) % starts.length); // at = -1 (fresh) → 0
              if (!open) {
                place();
                setOpen(true);
              }
              return;
            }
          }
          setQuery(v);
          setHi(0);
          if (!open) {
            place();
            setOpen(true);
          }
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && e.altKey) {
            e.preventDefault();
            if (open) close();
            else openList();
          } else if (e.key === "ArrowDown") {
            e.preventDefault();
            if (!open) openList();
            else if (filtered.length) setHi((h) => (h + 1) % filtered.length);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            if (open && filtered.length)
              setHi((h) => (h - 1 + filtered.length) % filtered.length);
          } else if (e.key === "Home" && open) {
            e.preventDefault();
            setHi(0);
          } else if (e.key === "End" && open) {
            e.preventDefault();
            setHi(Math.max(0, filtered.length - 1));
          } else if (e.key === "PageDown" && open) {
            e.preventDefault();
            setHi((h) => Math.min(h + 10, Math.max(0, filtered.length - 1)));
          } else if (e.key === "PageUp" && open) {
            e.preventDefault();
            setHi((h) => Math.max(h - 10, 0));
          } else if (e.key === "Enter") {
            if (open && filtered[hi]) {
              e.preventDefault(); // never submit the surrounding form
              pick(filtered[hi]);
            }
          } else if (e.key === "Tab") {
            // Tab = take the highlighted match AND move to the next field —
            // the fastest entry move: type "sin", press Tab, done. If the
            // list was never opened (plain Tab-through), nothing happens.
            if (open && filtered.length > 0 && filtered[hi]) {
              pickAndTab(filtered[hi]);
              // no preventDefault: focus jumps to the next field as usual
            }
          } else if (e.key === "Escape") {
            close();
          }
        }}
      />

      {open &&
        rect &&
        createPortal(
          <ul
            ref={listRef}
            style={listStyle}
            className="no-print z-[60] max-h-[300px] overflow-auto rounded-md border border-border bg-surface py-1 shadow-lg"
          >
            {filtered.length === 0 && (
              <li className="px-3 py-2 text-[12px] text-ink-subtle">
                {emptyText}
              </li>
            )}
            {filtered.map((o, i) => (
              <li
                key={o.value || "(none)"}
                onMouseDown={
                  (e) => e.preventDefault() /* keep focus so click lands */
                }
                onClick={() => pick(o)}
                onMouseEnter={() => setHi(i)}
                className={[
                  "cursor-pointer px-3 py-1.5 text-[13px]",
                  i === hi
                    ? "bg-brand-soft text-brand"
                    : "text-ink hover:bg-bg",
                  o.value === value ? "font-medium" : "",
                ].join(" ")}
              >
                {o.label}
              </li>
            ))}
          </ul>,
          document.body,
        )}
    </div>
  );
}
