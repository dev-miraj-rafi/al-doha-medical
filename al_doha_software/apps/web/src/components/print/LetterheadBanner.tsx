import { useState } from "react";

export function LetterheadBanner({
  letterheadKey,
  clinicName,
  clinicAddress,
  variant = "full",
}: {
  letterheadKey: string;
  clinicName: string;
  clinicAddress: string;
  variant?: "full" | "compact";
  width?: number;
  height?: number;
}) {
  const [failed, setFailed] = useState(false);

  const imgStyle =
    variant === "compact"
      ? ({
          width: "84%",
          maxWidth: "158mm",
          height: "auto",
          display: "block",
          margin: "0 auto",
        } as const)
      : ({
          width: "98%",
          maxWidth: "180mm",
          height: "auto",
          display: "block",
          margin: "0 auto",
        } as const);

  if (failed) {
    return (
      <div
        style={{
          width: variant === "compact" ? "84%" : "98%",
          maxWidth: variant === "compact" ? "158mm" : "180mm",
          margin: "0 auto",
          textAlign: "center",
          borderBottom: "2px solid #0b5394",
          padding: "8px 4px",
        }}
      >
        <div style={{ fontSize: "22px", fontWeight: "bold", color: "#0b5394" }}>
          {clinicName}
        </div>
        <div style={{ fontSize: "12px", color: "#0b5394" }}>{clinicAddress}</div>
        <div style={{ fontSize: "11px", color: "#0b5394" }}>
          A Medical Check-up Center with all the modern facilities
        </div>
      </div>
    );
  }

  return (
    <img
      src={`/api/print/branding/${encodeURIComponent(letterheadKey)}`}
      alt={clinicName}
      style={imgStyle}
      onError={() => setFailed(true)}
    />
  );
}
