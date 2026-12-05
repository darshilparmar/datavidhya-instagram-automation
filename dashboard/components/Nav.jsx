"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  ["/stats", "Stats", "M4 20V10m6 10V4m6 16v-7m4 7H2"],
  ["/rules", "Rules", "M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2"],
  ["/leads", "Leads", "M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6M22 19v-1a4 4 0 0 0-3-3.9M16 4.1a3 3 0 0 1 0 5.8"],
  ["/schedule", "Schedule", "M8 2v4m8-4v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2"],
];

export default function Nav() {
  const path = usePathname();
  return (
    <nav className="nav">
      <Link href="/stats" className="brand">
        <span className="brand-mark">D</span> datavidhya
      </Link>
      {TABS.map(([href, label, d]) => (
        <Link key={href} href={href} className={"tab" + (path.startsWith(href) ? " active" : "")}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
          {label}
        </Link>
      ))}
      <span className="spacer" />
      <a className="handle" href="https://www.instagram.com/datavidhya/" target="_blank" rel="noreferrer">@datavidhya ↗</a>
    </nav>
  );
}
