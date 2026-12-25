import { useEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Printer, X } from "lucide-react";
import { apiFetch } from "../lib/api";
import { isoToDotDate, isoToShortDotDate } from "../lib/dateFormat";
import { Alert, Button } from "../components/ui/Primitives";

interface SaudiFinalReceiptRecord {
  record: {
    id: string;
    recordCode: string | null;
    passengerName: string;
    passportNoRaw: string;
    dateOfBirth: string | null;
    referenceName: string | null;
    amountPaid: number | null;
    capturedDate: string;
  };
}

export function SaudiFinalReceiptPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const recQ = useQuery({
    queryKey: ["saudi-final", "receipt", id],
    enabled: Boolean(id),
    queryFn: () => apiFetch<SaudiFinalReceiptRecord>(`/api/saudi-final/records/${id}`),
  });

  useEffect(() => {
    if (!recQ.data?.record) return;
    const prev = document.title;
    document.title = `Saudi Final Receipt - ${recQ.data.record.passportNoRaw}`;
    return () => {
      document.title = prev || "AL Doha Medical Center";
    };
  }, [recQ.data]);

  function handleCancel() {
    window.close();
    setTimeout(() => {
      if (!window.closed) navigate("/saudi-final");
    }, 80);
  }

  const r = recQ.data?.record;

  return (
    <div className="sf-receipt-shell min-h-screen bg-[#eef3fa]">
      <style>{`
        @page {
          size: A5 portrait;
          margin: 0;
        }
        .a5-receipt-sheet {
          width: 148mm;
          min-height: 210mm;
          padding: 12mm;
          box-sizing: border-box;
          background: #ffffff;
          color: #000000;
          margin: 0 auto;
          font-family: Helvetica, Arial, sans-serif;
          box-shadow: 0 4px 18px rgba(0, 0, 0, 0.16);
        }
        @media print {
          .no-print {
            display: none !important;
          }
          html, body, #root, .sf-receipt-shell {
            background: #ffffff !important;
            margin: 0 !important;
            padding: 0 !important;
          }
          .a5-receipt-sheet {
            box-shadow: none !important;
            margin: 0 !important;
            width: 148mm !important;
            min-height: 210mm !important;
          }
        }
      `}</style>

      <header className="no-print sticky top-0 z-30 w-full border-b border-blue-200 bg-white/95 shadow-sm backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3">
          <Button type="button" variant="secondary" onClick={handleCancel}>
            <X className="h-4 w-4" />
            Cancel
          </Button>
          <div className="text-center text-sm font-bold text-ink">
            Saudi Final Money Receipt (A5)
          </div>
          <Button
            type="button"
            disabled={!r}
            onClick={() => window.print()}
            className="rounded-xl px-6 py-2.5 text-base font-bold"
          >
            <Printer className="h-5 w-5" />
            Print
          </Button>
        </div>
      </header>

      <div className="px-2 py-6 sm:px-4">
        {recQ.isError && (
          <div className="no-print mx-auto mb-4 max-w-[148mm]">
            <Alert tone="danger">
              {recQ.error instanceof Error ? recQ.error.message : "Failed to load receipt"}
            </Alert>
          </div>
        )}

        {r && (
          <div className="a5-receipt-sheet">
            <div style={{ border: "2px solid #000", padding: "18px 20px", minHeight: "178mm", display: "flex", flexDirection: "column", justifyContent: "space-between", boxSizing: "border-box" }}>
              <div>
                {/* Strictly Black & White Header — Zero Clinic Name */}
                <div style={{ textAlign: "center", paddingBottom: "14px", borderBottom: "2px solid #000" }}>
                  <div style={{ fontSize: "24px", fontWeight: 800, letterSpacing: "1.5px", textTransform: "uppercase" }}>
                    SAUDI FINAL
                  </div>
                  <div style={{ marginTop: "6px", display: "inline-block", border: "1px solid #000", padding: "3px 16px", fontSize: "13px", fontWeight: 700, letterSpacing: "0.5px" }}>
                    MONEY RECEIPT
                  </div>
                </div>

                <table style={{ width: "100%", borderCollapse: "collapse", marginTop: "22px", fontSize: "13px" }}>
                  <tbody>
                    <tr>
                      <td style={{ border: "1px solid #000", padding: "9px 12px", fontWeight: 700, width: "36%" }}>ID</td>
                      <td style={{ border: "1px solid #000", padding: "9px 12px", fontWeight: 600 }}>{r.recordCode || "—"}</td>
                    </tr>
                    <tr>
                      <td style={{ border: "1px solid #000", padding: "9px 12px", fontWeight: 700 }}>Date</td>
                      <td style={{ border: "1px solid #000", padding: "9px 12px" }}>{isoToShortDotDate(r.capturedDate)}</td>
                    </tr>
                    <tr>
                      <td style={{ border: "1px solid #000", padding: "9px 12px", fontWeight: 700 }}>Name</td>
                      <td style={{ border: "1px solid #000", padding: "9px 12px", fontWeight: 700 }}>{r.passengerName}</td>
                    </tr>
                    <tr>
                      <td style={{ border: "1px solid #000", padding: "9px 12px", fontWeight: 700 }}>Passport No.</td>
                      <td style={{ border: "1px solid #000", padding: "9px 12px", fontWeight: 700 }}>{r.passportNoRaw}</td>
                    </tr>
                    <tr>
                      <td style={{ border: "1px solid #000", padding: "9px 12px", fontWeight: 700 }}>Date of Birth</td>
                      <td style={{ border: "1px solid #000", padding: "9px 12px" }}>{r.dateOfBirth ? isoToDotDate(r.dateOfBirth) : "—"}</td>
                    </tr>
                    <tr>
                      <td style={{ border: "1px solid #000", padding: "9px 12px", fontWeight: 700 }}>Reference</td>
                      <td style={{ border: "1px solid #000", padding: "9px 12px" }}>{r.referenceName || "—"}</td>
                    </tr>
                    <tr>
                      <td style={{ border: "1px solid #000", padding: "11px 12px", fontWeight: 700, fontSize: "14px" }}>Amount Paid</td>
                      <td style={{ border: "1px solid #000", padding: "11px 12px", fontWeight: 800, fontSize: "15px" }}>
                        {r.amountPaid !== null ? `${r.amountPaid.toLocaleString("en-BD")} /=` : "—"}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", paddingTop: "36px" }}>
                <div style={{ width: "170px", borderTop: "1px solid #000", textAlign: "center", paddingTop: "6px", fontSize: "12px", fontWeight: 700 }}>
                  Authorized Signature
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
