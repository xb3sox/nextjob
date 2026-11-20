import { ImageResponse } from "next/og";

import { appConfig } from "~/config/app";

export const alt = appConfig.name;
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

/* Ink/brass hex values mirror the `ink` theme tokens (see
   packages/ui/shared/src/styles/themes/colors/ink.ts); the OG renderer has no
   access to app CSS variables, so the equivalents are inlined here.
   oklch(0.17 0.02 260) = #0a1018, oklch(0.20 0.02 260) = #11161f,
   oklch(0.93 0.005 95) = #e9e8e4, oklch(0.70 0.012 260) = #9a9fa6,
   oklch(0.72 0.10 80) = #c69e58, oklch(0.28 0.015 260) = #252930. */

export default async function Image({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  // The image renderer (Satori) cannot shape Arabic script: an Arabic card
  // failed to render at all ("lookupType 5 … not supported"), so a shared
  // Arabic page had no preview. Arabic pages use the English card.
  const isSpanish = locale === "es";

  const title = isSpanish
    ? "Un perfil. Cada oportunidad. Menos esfuerzo."
    : "One Profile. Every Opportunity. Less Work.";

  const description = isSpanish
    ? "El copiloto de carrera autónomo con IA y verificación de datos."
    : "The autonomous, truth-grounded AI career copilot.";

  return new ImageResponse(
    <div
      style={{
        height: "100%",
        width: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "flex-start",
        justifyContent: "space-between",
        backgroundColor: "#0a1018",
        color: "#e9e8e4",
        padding: 64,
        fontFamily: "system-ui, sans-serif",
        direction: "ltr",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 16,
        }}
      >
        <div
          style={{
            width: 48,
            height: 48,
            borderRadius: 12,
            background: "linear-gradient(135deg, #b8892f, #8a6520)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 28,
            fontWeight: 900,
            color: "#0a1018",
          }}
        >
          N
        </div>
        <span style={{ fontSize: 32, fontWeight: 800, letterSpacing: -0.5 }}>
          {appConfig.name}
        </span>
        <span
          style={{
            fontSize: 14,
            padding: "4px 12px",
            borderRadius: 9999,
            border: "1px solid rgba(198, 158, 88, 0.45)",
            backgroundColor: "rgba(198, 158, 88, 0.12)",
            color: "#c69e58",
            fontWeight: 600,
            marginLeft: 8,
          }}
        >
          Autonomous Career Agent
        </span>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <h1
          style={{
            fontSize: 56,
            fontWeight: 800,
            lineHeight: 1.15,
            margin: 0,
            letterSpacing: -1,
            // Solid ink-on-night text: gradient text is banned (DESIGN.md).
            color: "#e9e8e4",
          }}
        >
          {title}
        </h1>
        <p
          style={{
            fontSize: 24,
            color: "#9a9fa6",
            margin: 0,
            maxWidth: 900,
            lineHeight: 1.4,
          }}
        >
          {description}
        </p>
      </div>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          width: "100%",
          borderTop: "1px solid #252930",
          paddingTop: 32,
          fontSize: 16,
          color: "#9a9fa6",
        }}
      >
        <div style={{ display: "flex", gap: 24 }}>
          <span style={{ display: "flex", alignItems: "center" }}>
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: 8,
                background: "#c69e58",
                marginRight: 10,
              }}
            />
            Zero-Fabrication Tailoring
          </span>
          <span style={{ display: "flex", alignItems: "center" }}>
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: 8,
                background: "#c69e58",
                marginRight: 10,
              }}
            />
            SHA-256 Receipts
          </span>
          <span style={{ display: "flex", alignItems: "center" }}>
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: 8,
                background: "#c69e58",
                marginRight: 10,
              }}
            />
            Human Approval Gates
          </span>
        </div>
        <span
          style={{
            fontWeight: 700,
            letterSpacing: 1,
            color: "#c69e58",
          }}
        >
          NextJob
        </span>
      </div>
    </div>,
    {
      ...size,
    },
  );
}
