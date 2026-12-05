"use client";
import { useTransition } from "react";
import { refreshNow } from "@/app/rules/actions";

export default function RefreshButton() {
  const [pending, start] = useTransition();
  return (
    <button className="btn" disabled={pending} onClick={() => start(() => refreshNow())}>
      {pending ? "Refreshing…" : "Refresh now"}
    </button>
  );
}
