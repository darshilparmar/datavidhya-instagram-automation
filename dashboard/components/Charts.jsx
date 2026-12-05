"use client";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const short = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, "") + "M" : n >= 1e3 ? (n / 1e3).toFixed(n >= 1e4 ? 0 : 1).replace(/\.0$/, "") + "K" : String(n));
const dayLabel = (d) => {
  const today = new Date().toISOString().slice(0, 10);
  if (d === today) return "Today";
  return new Date(d + "T00:00:00Z").toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
};
const tooltipStyle = { background: "#141417", border: "1px solid #26262b", borderRadius: 10, color: "#f4f4f5" };

// series: [{ key, label, color }]
export default function DayBars({ data, series, height = 300, stacked = false }) {
  if (!data?.length) return <div className="empty">No data yet. It fills in after the first hourly snapshot.</div>;
  const rows = data.map((d) => ({ ...d, label: dayLabel(d.day) }));
  return (
    <div style={{ width: "100%", height }}>
      <ResponsiveContainer>
        <BarChart data={rows} margin={{ top: 24, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="#26262b" />
          <XAxis dataKey="label" tick={{ fill: "#9a9aa3", fontSize: 12 }} tickLine={false} axisLine={{ stroke: "#26262b" }} interval="preserveStartEnd" minTickGap={18} />
          <YAxis tickFormatter={short} tick={{ fill: "#9a9aa3", fontSize: 12 }} tickLine={false} axisLine={false} width={48} />
          <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "rgba(255,255,255,.04)" }} formatter={(v) => (v ?? 0).toLocaleString("en-IN")} />
          {series.length > 1 && <Legend wrapperStyle={{ color: "#9a9aa3", fontSize: 13 }} />}
          {series.map((s) => (
            <Bar key={s.key} dataKey={s.key} name={s.label} fill={s.color} radius={[4, 4, 0, 0]} stackId={stacked ? "a" : undefined} maxBarSize={34} isAnimationActive={false} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
