import React from "react";

interface BayTwinLogoProps {
  theme?: "light" | "dark";
  showWordmark?: boolean;
  size?: "sm" | "md" | "lg";
}

export function BayTwinLogo({ theme = "dark", showWordmark = true, size = "md" }: BayTwinLogoProps) {
  const iconSize = size === "sm" ? 26 : size === "lg" ? 40 : 32;
  const textSize = size === "sm" ? "text-[15px]" : size === "lg" ? "text-2xl" : "text-[17px]";

  const strokePrimary = theme === "light" ? "#09090b" : "#f8fafc";
  const fillAccent = "#2563eb";
  const wordColor = theme === "light" ? "text-zinc-950" : "text-white";
  const twinColor = theme === "light" ? "text-zinc-500" : "text-slate-400";

  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        {/* Outer architectural isometric bay frame */}
        <path
          d="M18 3L31 10.5V25.5L18 33L5 25.5V10.5L18 3Z"
          stroke={strokePrimary}
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        {/* Inner structural bay divider */}
        <path d="M18 18V33" stroke={strokePrimary} strokeWidth="2" />
        <path d="M18 18L31 10.5" stroke={strokePrimary} strokeWidth="2" />
        <path d="M18 18L5 10.5" stroke={strokePrimary} strokeWidth="2" />
        {/* Highlighted twin bay cell */}
        <path d="M18 3L31 10.5L18 18L5 10.5L18 3Z" fill={fillAccent} fillOpacity="0.18" />
        <path d="M18 18L31 10.5V20L18 27.5V18Z" fill={fillAccent} />
      </svg>
      {showWordmark && (
        <span className={`${textSize} font-semibold tracking-tight ${wordColor}`}>
          Bay<span className={twinColor}>Twin</span>
        </span>
      )}
    </span>
  );
}
