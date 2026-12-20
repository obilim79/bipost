"use client";

import { useEffect, useRef } from "react";
import * as d3 from "d3";
import type { HashtagCount } from "@/lib/types";

interface D3HashtagChartProps {
  data: HashtagCount[];
  activeTag: string | null;
  onSelectTag: (tag: string) => void;
}

const CHART_COLORS = ["#6366f1", "#f43f5e", "#10b981", "#f59e0b", "#0ea5e9"];

export function D3HashtagChart({
  data,
  activeTag,
  onSelectTag,
}: D3HashtagChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const topData = data.slice(0, 5);
    d3.select(el).selectAll("*").remove();

    if (topData.length === 0) {
      return;
    }

    const width = el.clientWidth || 236;
    const height = 148;
    const margin = { top: 6, right: 26, bottom: 6, left: 78 };
    const innerW = Math.max(44, width - margin.left - margin.right);
    const innerH = height - margin.top - margin.bottom;

    const svg = d3
      .select(el)
      .append("svg")
      .attr("width", "100%")
      .attr("height", height)
      .attr("viewBox", `0 0 ${width} ${height}`)
      .attr("role", "img")
      .attr("aria-label", "Etiket yoğunluğu grafiği");

    const g = svg
      .append("g")
      .attr("transform", `translate(${margin.left},${margin.top})`);

    const maxVal = d3.max(topData, (d) => d.count) || 1;
    const x = d3.scaleLinear().domain([0, maxVal]).range([0, innerW]);

    const y = d3
      .scaleBand()
      .domain(topData.map((d) => d.tag))
      .range([0, innerH])
      .padding(0.28);

    // Background track bars
    g.selectAll(".track")
      .data(topData)
      .enter()
      .append("rect")
      .attr("class", "track")
      .attr("x", 0)
      .attr("y", (d) => y(d.tag) ?? 0)
      .attr("height", y.bandwidth())
      .attr("width", innerW)
      .attr("rx", 5)
      .attr("fill", "#f1f5f9");

    // Foreground data bars
    g.selectAll(".bar")
      .data(topData)
      .enter()
      .append("rect")
      .attr("class", "bar")
      .attr("y", (d) => y(d.tag) ?? 0)
      .attr("height", y.bandwidth())
      .attr("x", 0)
      .attr("rx", 5)
      .attr("fill", (d, i) => CHART_COLORS[i % CHART_COLORS.length])
      .attr("opacity", (d) =>
        activeTag && activeTag !== d.tag ? 0.45 : 1
      )
      .attr("width", (d) => Math.max(10, x(d.count)))
      .style("transition", "width 300ms ease, opacity 200ms ease")
      .style("cursor", "pointer")
      .on("click", (_, d) => onSelectTag(d.tag));

    // Labels
    g.selectAll(".label")
      .data(topData)
      .enter()
      .append("text")
      .attr("class", "label")
      .attr("x", -8)
      .attr("y", (d) => (y(d.tag) ?? 0) + y.bandwidth() / 2 + 4)
      .attr("text-anchor", "end")
      .attr("font-size", "11px")
      .attr("font-weight", (d) => (activeTag === d.tag ? "800" : "600"))
      .attr("fill", (d) => (activeTag === d.tag ? "#4f46e5" : "#334155"))
      .style("cursor", "pointer")
      .text((d) => (d.tag.length > 10 ? `${d.tag.slice(0, 9)}…` : d.tag))
      .on("click", (_, d) => onSelectTag(d.tag));

    // Values
    g.selectAll(".val")
      .data(topData)
      .enter()
      .append("text")
      .attr("class", "val")
      .attr("x", (d) => Math.max(10, x(d.count)) + 6)
      .attr("y", (d) => (y(d.tag) ?? 0) + y.bandwidth() / 2 + 4)
      .attr("font-size", "11px")
      .attr("font-weight", "700")
      .attr("fill", "#475569")
      .text((d) => String(d.count));
  }, [data, activeTag, onSelectTag]);

  if (data.length === 0) {
    return (
      <div className="h-36 flex items-center justify-center text-xs text-slate-400">
        Henüz etiket verisi yok.
      </div>
    );
  }

  return <div ref={containerRef} id="d3HashtagChart" className="w-full h-[148px]" />;
}
