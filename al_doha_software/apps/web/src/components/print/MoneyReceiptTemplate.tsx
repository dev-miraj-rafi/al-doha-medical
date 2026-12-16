import type { IssuedReportSnapshotV1 } from "@aldoha/shared";
import { LetterheadBanner } from "./LetterheadBanner";

export function MoneyReceiptTemplate({ data }: { data: IssuedReportSnapshotV1 }) {
  const photoSrc = data.media_versions.photo_version_id
    ? `/api/attachments/versions/${data.media_versions.photo_version_id}/content`
    : null;

  return (
    <div style={{ fontFamily: "Verdana, Geneva, sans-serif", fontSize: "12px", color: "#000" }}>
      <table width="95%" align="center" style={{ borderCollapse: "collapse", margin: "0 auto" }}>
        <tbody>
          <tr>
            <td align="center">
              <LetterheadBanner
                letterheadKey={data.branding.letterhead_key}
                clinicName={data.branding.clinic_name}
                clinicAddress={data.branding.clinic_address}
                width={600}
                height={100}
              />
            </td>
          </tr>
        </tbody>
      </table>

      <div style={{ height: "14px" }} />

      <table
        width="30%"
        align="center"
        style={{ border: "1px solid black", borderCollapse: "collapse", margin: "0 auto" }}
      >
        <tbody>
          <tr>
            <td align="center" style={{ border: "1px solid black", fontSize: "18px", fontWeight: "bold", padding: "3px 8px" }}>
              Money Receipt
            </td>
          </tr>
        </tbody>
      </table>

      <div style={{ height: "14px" }} />

      <table
        width="95%"
        align="center"
        cellPadding={5}
        cellSpacing={0}
        style={{
          border: "2px solid black",
          borderCollapse: "collapse",
          margin: "0 auto",
          fontSize: "12px",
        }}
      >
        <tbody>
          <tr>
            <td width="22%" height={25}>&nbsp;&nbsp;Reg No.</td>
            <td width="15%">{data.case.reg_no}</td>
            <td width="21%" align="right">Date of Exam :</td>
            <td width="14%">&nbsp;{data.case.exam_date || data.case.reg_date}</td>
            <td width="28%" rowSpan={5} align="center">
              {photoSrc ? (
                <img
                  src={photoSrc}
                  alt="Photo"
                  width={100}
                  height={116}
                  style={{ width: "100px", height: "116px", border: "1px solid black", objectFit: "cover" }}
                />
              ) : (
                <div style={{ width: "100px", height: "116px", border: "1px solid black", margin: "0 auto" }} />
              )}
            </td>
          </tr>
          <tr>
            <td height={25}>&nbsp;&nbsp;Country :</td>
            <td colSpan={2}><strong>{data.case.country}</strong></td>
            <td>&nbsp;</td>
          </tr>
          <tr>
            <td height={25}>&nbsp;&nbsp;Full Name :</td>
            <td colSpan={2}>{data.patient.full_name}</td>
            <td>&nbsp;</td>
          </tr>
          <tr>
            <td height={25}>&nbsp;&nbsp;Father&apos;s Name :</td>
            <td colSpan={2}>{data.patient.father_name}</td>
            <td>&nbsp;</td>
          </tr>
          <tr>
            <td height={25}>&nbsp;&nbsp;Passport No :</td>
            <td colSpan={2}>{data.patient.passport_no}</td>
            <td>&nbsp;</td>
          </tr>
          <tr>
            <td height={25}>&nbsp;&nbsp;Date of Birth :</td>
            <td colSpan={2}>{data.patient.dob}</td>
            <td colSpan={2}>Sex : {data.patient.gender}</td>
          </tr>
          <tr>
            <td height={25}>&nbsp;&nbsp;Amount :</td>
            <td colSpan={2}>
              {data.case.receipt.amount ? `${data.case.receipt.amount} /=` : "/="}
            </td>
            <td colSpan={2}>Agency : {data.case.agency}</td>
          </tr>
          <tr>
            <td height={25}><strong>&nbsp;&nbsp;In Word :</strong></td>
            <td colSpan={4}><strong>{data.case.receipt.in_word}</strong></td>
          </tr>
          <tr>
            <td height={25} colSpan={5}>&nbsp;</td>
          </tr>
          <tr>
            <td height={25} colSpan={4}>&nbsp;</td>
            <td align="left"><u>Authorized Signature</u></td>
          </tr>
          <tr>
            <td height={20} colSpan={5}>&nbsp;</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
