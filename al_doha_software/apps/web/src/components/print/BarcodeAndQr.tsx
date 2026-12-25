import { useEffect, useRef, useState } from "react";
import JsBarcode from "jsbarcode";
import QRCode from "qrcode";

export function InlineCode128Barcode({ value }: { value: string }) {
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (!svgRef.current || !value) return;
    try {
      JsBarcode(svgRef.current, value, {
        format: "CODE128",
        displayValue: false,
        margin: 0,
        width: 1.55,
        height: 22,
        background: "#ffffff",
        lineColor: "#000000",
      });
    } catch {
      // ignore invalid chars
    }
  }, [value]);

  return (
    <svg
      ref={svgRef}
      style={{ height: "22px", width: "auto", maxWidth: "215px", display: "block" }}
      aria-label={`Barcode ${value}`}
    />
  );
}

export function InlineQrCode({ value }: { value: string }) {
  const [svgMarkup, setSvgMarkup] = useState<string>("");

  useEffect(() => {
    let active = true;
    void QRCode.toString(value, {
      type: "svg",
      margin: 0,
      width: 86,
      color: { dark: "#000000", light: "#ffffff" },
    }).then((svg) => {
      if (active) setSvgMarkup(svg);
    });
    return () => {
      active = false;
    };
  }, [value]);

  return (
    <div
      style={{ width: "86px", height: "86px", display: "block" }}
      dangerouslySetInnerHTML={{ __html: svgMarkup }}
      aria-label="Report Verification QR Code"
    />
  );
}
