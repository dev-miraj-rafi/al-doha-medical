import type { IssuedReportSnapshotV1 } from "@aldoha/shared";
import { LetterheadBanner } from "./LetterheadBanner";

export function PreTestTemplate({ data }: { data: IssuedReportSnapshotV1 }) {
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
                width={726}
                height={142}
              />
            </td>
          </tr>
        </tbody>
      </table>

      <div style={{ height: "18px" }} />

      <table width="47%" align="center" style={{ borderCollapse: "collapse", margin: "0 auto" }}>
        <tbody>
          <tr>
            <td align="center" style={{ fontSize: "18px", fontWeight: "bold" }}>
              MEDICAL EXAMINATION REPORT
            </td>
          </tr>
        </tbody>
      </table>

      <div style={{ height: "10px" }} />

      <table
        width="30%"
        align="center"
        style={{ border: "1px solid black", borderCollapse: "collapse", margin: "0 auto" }}
      >
        <tbody>
          <tr>
            <td align="center" style={{ border: "1px solid black", fontSize: "18px", padding: "2px 8px" }}>
              <strong>{data.case.country}</strong>
            </td>
          </tr>
        </tbody>
      </table>

      <div style={{ height: "14px" }} />

      <table
        width="95%"
        align="center"
        cellPadding={2}
        cellSpacing={0}
        style={{ borderCollapse: "collapse", margin: "0 auto", fontSize: "12px" }}
      >
        <tbody>
          <tr>
            <td width="28%" rowSpan={7} align="center">
              {photoSrc ? (
                <img
                  src={photoSrc}
                  alt="Photo"
                  width={120}
                  height={140}
                  style={{ width: "120px", height: "140px", border: "1px solid black", objectFit: "cover" }}
                />
              ) : (
                <div style={{ width: "120px", height: "140px", border: "1px solid black", margin: "0 auto" }} />
              )}
            </td>
            <td width="15%">Reg No. :</td>
            <td colSpan={2}>{data.case.reg_no}</td>
            <td width="25%" align="right">Date of Exam</td>
            <td width="20%">: {data.case.exam_date || data.case.reg_date}</td>
          </tr>
          <tr>
            <td colSpan={2}>Full Name</td>
            <td width="7%" align="center">:</td>
            <td colSpan={2}><strong>{data.patient.full_name}</strong></td>
          </tr>
          <tr>
            <td colSpan={2}>Father&apos;s Name</td>
            <td align="center">:</td>
            <td colSpan={2}>{data.patient.father_name}</td>
          </tr>
          <tr>
            <td colSpan={2}>Mother&apos;s Name</td>
            <td align="center">:</td>
            <td colSpan={2}>{data.patient.mother_name}</td>
          </tr>
          <tr>
            <td colSpan={2}>Passport No</td>
            <td align="center">:</td>
            <td colSpan={2}>{data.patient.passport_no}</td>
          </tr>
          <tr>
            <td colSpan={2}>Date of Birth</td>
            <td align="center">:</td>
            <td>{data.patient.dob}</td>
            <td>Sex : {data.patient.gender}</td>
          </tr>
          <tr>
            <td colSpan={2}>Agency</td>
            <td align="center">:</td>
            <td colSpan={2}>{data.case.agency}</td>
          </tr>
        </tbody>
      </table>

      <div style={{ height: "18px" }} />

      <table
        width="95%"
        align="center"
        cellPadding={2}
        cellSpacing={0}
        style={{ borderCollapse: "collapse", margin: "0 auto", fontSize: "12px" }}
      >
        <tbody>
          <tr>
            <td colSpan={3} align="center" style={{ border: "1px solid black", fontWeight: "bold" }}>
              LABORATORY INVESTIGATIONS
            </td>
            <td width="4%">&nbsp;</td>
            <td colSpan={2} align="center" style={{ border: "1px solid black", fontWeight: "bold" }}>
              PHYSICAL EXAMINATION
            </td>
          </tr>
          <tr>
            <td width="17%" rowSpan={4} align="center" style={{ border: "1px solid black", fontWeight: "bold" }}>
              SEROLOGY
            </td>
            <td width="20%" style={{ border: "1px solid black", paddingLeft: "4px" }}>HBsAg</td>
            <td width="19%" style={{ border: "1px solid black", paddingLeft: "4px" }}>{data.vitals_and_lab.hbsag}</td>
            <td>&nbsp;</td>
            <td width="19%" style={{ border: "1px solid black", paddingLeft: "4px" }}>Height</td>
            <td width="21%" style={{ border: "1px solid black", paddingLeft: "4px" }}>
              {data.vitals_and_lab.height_cm ? `${data.vitals_and_lab.height_cm} cm` : ""}
            </td>
          </tr>
          <tr>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>VDRL</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>{data.vitals_and_lab.vdrl}</td>
            <td>&nbsp;</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>Weight</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>
              {data.vitals_and_lab.weight_kg ? `${data.vitals_and_lab.weight_kg} kg` : ""}
            </td>
          </tr>
          <tr>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>TPHA</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>{data.vitals_and_lab.tpha}</td>
            <td>&nbsp;</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>Pulse</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>
              {data.vitals_and_lab.pulse_bpm ? `${data.vitals_and_lab.pulse_bpm} bpm` : ""}
            </td>
          </tr>
          <tr>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>Blood Group</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>{data.vitals_and_lab.blood_group}</td>
            <td>&nbsp;</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>Blood Pressure (BP)</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>
              {data.vitals_and_lab.bp ? `${data.vitals_and_lab.bp} mm of Hg` : ""}
            </td>
          </tr>
          <tr>
            <td colSpan={3}>&nbsp;</td>
            <td>&nbsp;</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>Heart</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>NAD</td>
          </tr>
          <tr>
            <td rowSpan={2} align="center" style={{ border: "1px solid black", fontWeight: "bold" }}>
              BIOCHEMICAL
            </td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>S. Bilirubin</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>
              {data.vitals_and_lab.s_bilirubin ? `${data.vitals_and_lab.s_bilirubin} mg/dl` : ""}
            </td>
            <td>&nbsp;</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>Liver</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>NORMAL</td>
          </tr>
          <tr>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>Sugar Random</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>
              {data.vitals_and_lab.rbs ? `${data.vitals_and_lab.rbs} mmol/L` : ""}
            </td>
            <td>&nbsp;</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>Spleen</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>NORMAL</td>
          </tr>
          <tr>
            <td colSpan={3}>&nbsp;</td>
            <td>&nbsp;</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>Eye (LT)</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>6/6</td>
          </tr>
          <tr>
            <td rowSpan={3} align="center" style={{ border: "1px solid black", fontWeight: "bold" }}>
              HEMATOLOGY
            </td>
            <td rowSpan={3} style={{ border: "1px solid black", paddingLeft: "4px" }}>Hemoglobin</td>
            <td rowSpan={3} style={{ border: "1px solid black", paddingLeft: "4px" }}>
              {data.vitals_and_lab.haemoglobin ? `${data.vitals_and_lab.haemoglobin} mg/dl` : ""}
            </td>
            <td>&nbsp;</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>Eye (RT)</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>6/6</td>
          </tr>
          <tr>
            <td>&nbsp;</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>ENT</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>NAD</td>
          </tr>
          <tr>
            <td>&nbsp;</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>Skin</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>CLEAR</td>
          </tr>
          <tr>
            <td colSpan={3}>&nbsp;</td>
            <td>&nbsp;</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>Physical Condition</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>NORMAL</td>
          </tr>
          <tr>
            <td align="center" style={{ border: "1px solid black", fontWeight: "bold" }}>URINE</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>Pregnancy Test</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>{data.vitals_and_lab.pregnancy}</td>
            <td>&nbsp;</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>Chest P/A View</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>{data.vitals_and_lab.chest_xray}</td>
          </tr>
        </tbody>
      </table>

      <div style={{ height: "22px" }} />

      <table width="95%" align="center" style={{ borderCollapse: "collapse", margin: "0 auto", fontSize: "12px" }}>
        <tbody>
          <tr>
            <td width="10%" height={30}>&nbsp;</td>
            <td width="29%" align="center" valign="top">This Person is Found Medically,</td>
            <td width="61%">&nbsp;</td>
          </tr>
          <tr>
            <td height={24}>&nbsp;</td>
            <td align="center">
              <div
                style={{
                  border: "1px solid black",
                  fontSize: "16px",
                  fontWeight: "bold",
                  color: "#030",
                  width: "55%",
                  margin: "0 auto",
                  padding: "2px 6px",
                }}
              >
                {data.case.medical_status}
              </div>
            </td>
            <td>&nbsp;</td>
          </tr>
          <tr>
            <td height={34}>&nbsp;</td>
            <td align="center" valign="bottom">For the above mentioned tests</td>
            <td align="right" valign="bottom" style={{ paddingRight: "40px", fontWeight: "bold" }}>
              <u>Doctor&apos;s Signature</u>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
