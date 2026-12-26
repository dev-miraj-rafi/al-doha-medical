import type { IssuedReportSnapshotV1 } from "@aldoha/shared";
import { LetterheadBanner } from "./LetterheadBanner";

export function MoneyReceiptTemplate({ data }: { data: IssuedReportSnapshotV1 }) {
  const photoSrc = data.media_versions.photo_version_id
    ? `/api/attachments/versions/${data.media_versions.photo_version_id}/content`
    : null;
  const amountText = (data.case.receipt.amount || data.case.receipt.paid || "").trim();

  return (
    <div style={{ fontFamily: "Verdana, Geneva, sans-serif", fontSize: "12px", color: "#000" }}>
      {/* Unified House-82 Letterhead Banner (compact ratio matching original Money Receipt) */}
      <div style={{ marginBottom: "14px" }}>
        <LetterheadBanner
          variant="compact"
          letterheadKey={data.branding.letterhead_key}
          clinicName={data.branding.clinic_name}
          clinicAddress={data.branding.clinic_address}
        />
      </div>

      {/* Centered Bordered Title Box */}
      <div style={{ textAlign: "center", marginBottom: "12px" }}>
        <span
          style={{
            display: "inline-block",
            width: "30%",
            minWidth: "180px",
            border: "1px solid #000",
            fontSize: "18px",
            fontWeight: 700,
            padding: "4px 12px",
            lineHeight: 1.25,
          }}
        >
          Money Receipt
        </span>
      </div>

      {/* Outer 2px Solid Receipt Box */}
      <div
        style={{
          width: "100%",
          border: "2px solid #000",
          padding: "10px 14px 12px 14px",
          boxSizing: "border-box",
        }}
      >
        <table
          style={{
            width: "100%",
            tableLayout: "fixed",
            borderCollapse: "collapse",
            fontSize: "12px",
            lineHeight: 1.45,
          }}
        >
          <colgroup>
            <col style={{ width: "21%" }} />
            <col style={{ width: "18%" }} />
            <col style={{ width: "21%" }} />
            <col style={{ width: "15%" }} />
            <col style={{ width: "25%" }} />
          </colgroup>
          <tbody>
            <tr>
              <td style={{ padding: "5px 4px" }}>Reg No.</td>
              <td style={{ padding: "5px 4px", whiteSpace: "nowrap" }}>{data.case.reg_no}</td>
              <td
                style={{
                  padding: "5px 6px 5px 4px",
                  textAlign: "right",
                  whiteSpace: "nowrap",
                }}
              >
                Date of Exam :
              </td>
              <td style={{ padding: "5px 4px", whiteSpace: "nowrap" }}>
                {data.case.exam_date || data.case.reg_date}
              </td>
              <td
                rowSpan={5}
                style={{
                  textAlign: "center",
                  verticalAlign: "middle",
                  padding: "4px",
                }}
              >
                {photoSrc ? (
                  <img
                    src={photoSrc}
                    alt="Passenger Photo"
                    width={100}
                    height={116}
                    style={{
                      width: "100px",
                      height: "116px",
                      border: "1px solid #000",
                      objectFit: "contain",
                      backgroundColor: "#ffffff",
                      display: "block",
                      margin: "0 auto",
                    }}
                  />
                ) : (
                  <div
                    style={{
                      width: "100px",
                      height: "116px",
                      border: "1px solid #000",
                      margin: "0 auto",
                    }}
                  />
                )}
              </td>
            </tr>
            <tr>
              <td style={{ padding: "5px 4px" }}>Country :</td>
              <td colSpan={2} style={{ padding: "5px 4px" }}>
                <strong>{data.case.country}</strong>
              </td>
              <td style={{ padding: "5px 4px" }}>&nbsp;</td>
            </tr>
            <tr>
              <td style={{ padding: "5px 4px" }}>Full Name :</td>
              <td colSpan={3} style={{ padding: "5px 4px" }}>
                {data.patient.full_name}
              </td>
            </tr>
            <tr>
              <td style={{ padding: "5px 4px" }}>Father&apos;s Name :</td>
              <td colSpan={3} style={{ padding: "5px 4px" }}>
                {data.patient.father_name}
              </td>
            </tr>
            <tr>
              <td style={{ padding: "5px 4px" }}>Passport No :</td>
              <td colSpan={3} style={{ padding: "5px 4px" }}>
                {data.patient.passport_no}
              </td>
            </tr>
            <tr>
              <td style={{ padding: "5px 4px" }}>Date of Birth :</td>
              <td colSpan={2} style={{ padding: "5px 4px" }}>
                {data.patient.dob}
              </td>
              <td colSpan={2} style={{ padding: "5px 4px", whiteSpace: "nowrap" }}>
                Sex :&nbsp;{data.patient.gender}
              </td>
            </tr>
            <tr>
              <td style={{ padding: "5px 4px" }}>Amount :</td>
              <td colSpan={2} style={{ padding: "5px 4px" }}>
                {amountText ? `${amountText} /=` : "/="}
              </td>
              <td colSpan={2} style={{ padding: "5px 4px" }}>
                Agency :&nbsp;{data.case.agency}
              </td>
            </tr>
            <tr>
              <td style={{ padding: "5px 4px" }}>
                <strong>In Word :</strong>
              </td>
              <td colSpan={4} style={{ padding: "5px 4px" }}>
                <strong>{data.case.receipt.in_word}</strong>
              </td>
            </tr>
            <tr>
              <td colSpan={5} style={{ height: "36px" }}>&nbsp;</td>
            </tr>
            <tr>
              <td colSpan={4}>&nbsp;</td>
              <td style={{ textAlign: "center", whiteSpace: "nowrap", padding: "5px 4px" }}>
                <u>Authorized Signature</u>
              </td>
            </tr>
            <tr>
              <td colSpan={5} style={{ height: "14px" }}>&nbsp;</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
