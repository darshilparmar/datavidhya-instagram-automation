"use client";
import { useState } from "react";
import ScheduleForm from "@/components/ScheduleForm";
import TestForm from "@/components/TestForm";
import ImagePostForm from "@/components/ImagePostForm";

export default function ScheduleTabs({ keywords }) {
  const [tab, setTab] = useState("test");
  return (
    <div className="grid" style={{ gap: 12 }}>
      <div className="seg">
        <button className={tab === "test" ? "on" : ""} onClick={() => setTab("test")}>Hook test (2–3 trial reels → winner)</button>
        <button className={tab === "single" ? "on" : ""} onClick={() => setTab("single")}>Single reel</button>
        <button className={tab === "image" ? "on" : ""} onClick={() => setTab("image")}>Image post / Carousel</button>
      </div>
      {tab === "test" ? <TestForm keywords={keywords} /> : tab === "image" ? <ImagePostForm keywords={keywords} /> : <ScheduleForm keywords={keywords} />}
    </div>
  );
}
