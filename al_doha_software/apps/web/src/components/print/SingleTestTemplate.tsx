import type { IssuedReportSnapshotV1 } from "@aldoha/shared";
import { LetterheadBanner } from "./LetterheadBanner";

export function SingleTestTemplate({ data }: { data: IssuedReportSnapshotV1 }) {
  const meds = data.single_test.medicines.filter((m) => m.trim().length > 0);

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
                width={726}
                height={142}
              />
            </td>
          </tr>
        </tbody>
      </table>

      <div style={{ height: "28px" }} />

      <table
        width="40%"
        align="center"
        style={{ border: "1px solid black", borderCollapse: "collapse", margin: "0 auto" }}
      >
        <tbody>
          <tr>
            <td align="center" style={{ border: "1px solid black", fontSize: "18px", fontWeight: "bold", padding: "3px 8px" }}>
              MEDICAL CHECK-UP REPORT
            </td>
          </tr>
        </tbody>
      </table>

      <div style={{ height: "20px" }} />

      <table
        width="80%"
        align="center"
        cellPadding={4}
        cellSpacing={0}
        style={{ border: "1px solid black", borderCollapse: "collapse", margin: "0 auto", fontSize: "12px" }}
      >
        <tbody>
          <tr>
            <td width="19%" height={25} style={{ border: "1px solid black" }}>Reg No. :</td>
            <td width="48%" style={{ border: "1px solid black" }}>{data.case.reg_no}</td>
            <td width="33%" style={{ border: "1px solid black" }}>Date : {data.case.reg_date}</td>
          </tr>
          <tr>
            <td height={25} style={{ border: "1px solid black" }}>Country Name :</td>
            <td colSpan={2} style={{ border: "1px solid black" }}>{data.case.country}</td>
          </tr>
        </tbody>
      </table>

      <div style={{ height: "18px" }} />

      <table width="80%" align="center" style={{ borderCollapse: "collapse", margin: "0 auto", fontSize: "12px" }}>
        <tbody>
          <tr>
            <td height={25}>Certified that I have examined</td>
          </tr>
        </tbody>
      </table>

      <div style={{ height: "10px" }} />

      <table
        width="80%"
        align="center"
        cellPadding={4}
        cellSpacing={0}
        style={{ border: "1px solid black", borderCollapse: "collapse", margin: "0 auto", fontSize: "12px" }}
      >
        <tbody>
          <tr>
            <td width="19%" height={25} style={{ border: "1px solid black" }}>Patient Name :</td>
            <td width="52%" style={{ border: "1px solid black" }}>{data.patient.full_name}</td>
            <td width="8%" style={{ border: "1px solid black" }}>Age</td>
            <td width="21%" style={{ border: "1px solid black" }}>
              {data.patient.age_years !== null ? `${data.patient.age_years}  Yrs` : ""}
            </td>
          </tr>
          <tr>
            <td height={25} style={{ border: "1px solid black" }}>Father&apos;s Name :</td>
            <td style={{ border: "1px solid black" }}>{data.patient.father_name}</td>
            <td style={{ border: "1px solid black" }}>Sex</td>
            <td style={{ border: "1px solid black" }}>{data.patient.gender}</td>
          </tr>
        </tbody>
      </table>

      <div style={{ height: "16px" }} />

      <table width="80%" align="center" style={{ borderCollapse: "collapse", margin: "0 auto", fontSize: "12px" }}>
        <tbody>
          <tr>
            <td height={24}>Certified that the above mentioned person</td>
          </tr>
          <tr>
            <td height={24}>
              Having a {data.patient.nationality || "Bangladeshi"} National Passport Holder :{" "}
              {data.patient.passport_no}
            </td>
          </tr>
          <tr>
            <td height={24}>Find Him / Her Medically,</td>
          </tr>
          <tr>
            <td height={28} align="center" style={{ fontSize: "14px", fontWeight: "bold" }}>
              <u>Reports</u>
            </td>
          </tr>
        </tbody>
      </table>

      <div style={{ height: "10px" }} />

      <table
        width="69%"
        align="center"
        cellPadding={4}
        cellSpacing={0}
        style={{ border: "1px solid black", borderCollapse: "collapse", margin: "0 auto", fontSize: "12px" }}
      >
        <tbody>
          <tr>
            <td width="13%" height={25} align="center" style={{ border: "1px solid black", fontWeight: "bold" }}>
              SL. NO.
            </td>
            <td width="50%" style={{ border: "1px solid black", fontWeight: "bold" }}>Test Name</td>
            <td width="37%" style={{ border: "1px solid black", fontWeight: "bold" }}>Result</td>
          </tr>
          <tr>
            <td height={25} align="center" style={{ border: "1px solid black" }}>01</td>
            <td style={{ border: "1px solid black" }}>{data.single_test.test_name}</td>
            <td style={{ border: "1px solid black" }}>{data.single_test.result}</td>
          </tr>
        </tbody>
      </table>

      <div style={{ height: "14px" }} />

      <table width="69%" align="center" style={{ borderCollapse: "collapse", margin: "0 auto", fontSize: "12px" }}>
        <tbody>
          <tr>
            <td width="15%" height={25} style={{ fontWeight: "bold" }}>Comments:</td>
            <td><strong>{data.single_test.comments}</strong></td>
          </tr>
        </tbody>
      </table>

      <div style={{ height: "18px" }} />

      <table width="80%" align="center" style={{ borderCollapse: "collapse", margin: "0 auto", fontSize: "12px" }}>
        <tbody>
          <tr>
            <td width="62%" height={150} valign="top" style={{ fontWeight: "bold" }}>
              <u>Medicines:</u>
              <div style={{ marginTop: "6px", fontWeight: "normal", lineHeight: "1.6" }}>
                {meds.map((m, idx) => (
                  <div key={idx}>{m}</div>
                ))}
              </div>
            </td>
            <td width="38%" align="center" valign="bottom" style={{ fontWeight: "bold", paddingBottom: "18px" }}>
              <u>Doctor&apos;s Signature</u>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
