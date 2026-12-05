import { useEffect, useRef, useState } from "react";

/** The organization dashboard's menu: related pages grouped under one item
 * that opens on hover (or click / keyboard). A group with one page is a plain
 * button; a page in no group gets its own button at the end. */
const GROUPS: { label: string; items: string[] }[] = [
  { label: "Overview", items: ["Overview"] },
  { label: "Students", items: ["Students", "Student list", "Join codes", "Leaderboard"] },
  { label: "Assessments", items: ["Assessments", "Knowledge tests", "Proctoring"] },
  { label: "Assistant", items: ["Assistant"] },
  { label: "Reports", items: ["Reports", "Licence", "Access log"] },
  { label: "Settings", items: ["Staff", "College page", "Accessibility", "Colleges"] },
];

export function groupTabs(tabs: string[]): { label: string; items: string[] }[] {
  const grouped = GROUPS.map((g) => ({ label: g.label, items: g.items.filter((t) => tabs.includes(t)) })).filter((g) => g.items.length);
  const placed = new Set(grouped.flatMap((g) => g.items));
  return [...grouped, ...tabs.filter((t) => !placed.has(t)).map((t) => ({ label: t, items: [t] }))];
}

export default function OrgNav({ tabs, tab, onTab }: { tabs: string[]; tab: string; onTab: (name: string) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const nav = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !nav.current?.contains(event.target as Node)) setOpen(null);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [open]);

  function choose(name: string) {
    onTab(name);
    setOpen(null);
  }

  return (
    <nav ref={nav} className="org-nav" aria-label="Organization pages">
      {groupTabs(tabs).map((group) => {
        const active = group.items.includes(tab);
        if (group.items.length === 1) {
          const name = group.items[0];
          return (
            <button key={group.label} type="button" className={`org-nav-item${active ? " on" : ""}`} aria-current={active ? "page" : undefined}
              onClick={() => choose(name)}>{name}</button>
          );
        }
        const isOpen = open === group.label;
        return (
          <div key={group.label} className={`org-nav-group${isOpen ? " open" : ""}`}
            onMouseEnter={() => setOpen(group.label)} onMouseLeave={() => setOpen((o) => (o === group.label ? null : o))}>
            <button type="button" className={`org-nav-item${active ? " on" : ""}`} aria-haspopup="menu" aria-expanded={isOpen}
              onClick={() => setOpen(isOpen ? null : group.label)}>
              {group.label}{active && tab !== group.label ? <small> · {tab}</small> : null}
              <span className="org-nav-caret" aria-hidden="true">▾</span>
            </button>
            {isOpen && (
              <div className="org-nav-menu" role="menu" aria-label={group.label}>
                {group.items.map((name) => (
                  <button key={name} type="button" role="menuitem" className={tab === name ? "on" : ""} onClick={() => choose(name)}>{name}</button>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );
}
