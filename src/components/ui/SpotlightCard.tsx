"use client";

import type { PointerEvent, ReactNode } from "react";

interface SpotlightCardProps {
  children: ReactNode;
  className?: string;
  as?: "div" | "article" | "section";
  interactive?: boolean;
}

/**
 * Tactile FinTech card with pointer-tracking radial spotlight luminescence and hairline specular depth.
 */
export function SpotlightCard({
  children,
  className = "",
  as: Tag = "div",
  interactive = true,
}: SpotlightCardProps) {
  function handlePointerMove(e: PointerEvent<HTMLElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--mx", `${e.clientX - rect.left}px`);
    e.currentTarget.style.setProperty("--my", `${e.clientY - rect.top}px`);
  }

  return (
    <Tag
      onPointerMove={handlePointerMove}
      className={`lg-card lg-spotlight-surface ${
        interactive ? "lg-card-interactive" : ""
      } ${className}`}
    >
      {children}
    </Tag>
  );
}
