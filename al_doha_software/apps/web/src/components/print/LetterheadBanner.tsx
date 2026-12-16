import { useState } from "react";

export function LetterheadBanner({
  letterheadKey,
  clinicName,
  clinicAddress,
  width,
  height,
}: {
  letterheadKey: string;
  clinicName: string;
  clinicAddress: string;
  width: number;
  height: number;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        style={{
          width: `${width}px`,
          minHeight: `${height}px`,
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
      width={width}
      height={height}
      style={{ width: `${width}px`, height: `${height}px`, objectFit: "contain" }}
      onError={() => setFailed(true)}
    />
  );
}
