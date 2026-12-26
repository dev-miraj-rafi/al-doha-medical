import type { IssuedReportSnapshotV1 } from "@aldoha/shared";
import { LetterheadBanner } from "./LetterheadBanner";

export function PreTestTemplate({ data }: { data: IssuedReportSnapshotV1 }) {
  const photoSrc = data.media_versions.photo_version_id
    ? `/api/attachments/versions/${data.media_versions.photo_version_id}/content`
    : null;

  return (
    <div style={{ fontFamily: "Verdana, Geneva, sans-serif", fontSize: "11.5px", color: "#000" }}>
      {/* Unified House-82 Letterhead Banner */}
      <div style={{ marginBottom: "22px" }}>
        <LetterheadBanner
          variant="full"
          letterheadKey={data.branding.letterhead_key}
          clinicName={data.branding.clinic_name}
          clinicAddress={data.branding.clinic_address}
        />
      </div>

      {/* Title & Country Box */}
      <div
        style={{
          textAlign: "center",
          fontSize: "18px",
          fontWeight: 700,
          marginBottom: "10px",
          letterSpacing: "0.2px",
        }}
      >
        MEDICAL EXAMINATION REPORT
      </div>

      <div style={{ textAlign: "center", marginBottom: "18px" }}>
        <div
          style={{
            display: "inline-block",
            width: "30%",
            minWidth: "160px",
            border: "1px solid #000",
            fontSize: "17px",
            fontWeight: 700,
            padding: "4px 10px",
            lineHeight: 1.25,
          }}
        >
          {data.case.country}
        </div>
      </div>

      {/* Photo + Patient Information Table */}
      <table
        style={{
          width: "100%",
          tableLayout: "fixed",
          borderCollapse: "collapse",
          fontSize: "11.5px",
          lineHeight: 1.45,
        }}
      >
        <colgroup>
          <col style={{ width: "26%" }} />
          <col style={{ width: "14%" }} />
          <col style={{ width: "10%" }} />
          <col style={{ width: "4%" }} />
          <col style={{ width: "23%" }} />
          <col style={{ width: "23%" }} />
        </colgroup>
        <tbody>
          <tr>
            <td
              rowSpan={7}
              style={{
                textAlign: "center",
                verticalAlign: "middle",
                padding: "2px 10px 2px 0",
              }}
            >
              {photoSrc ? (
                <img
                  src={photoSrc}
                  alt="Passenger Photo"
                  width={120}
                  height={140}
                  style={{
                    width: "120px",
                    height: "140px",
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
                    width: "120px",
                    height: "140px",
                    border: "1px solid #000",
                    margin: "0 auto",
                  }}
                />
              )}
            </td>
            <td style={{ padding: "3px 2px", whiteSpace: "nowrap" }}>Reg No. :</td>
            <td colSpan={2} style={{ padding: "3px 2px", whiteSpace: "nowrap" }}>
              {data.case.reg_no}
            </td>
            <td style={{ padding: "3px 4px 3px 0", textAlign: "right", whiteSpace: "nowrap" }}>
              Date of Exam
            </td>
            <td style={{ padding: "3px 2px", whiteSpace: "nowrap" }}>
              : {data.case.exam_date || data.case.reg_date}
            </td>
          </tr>
          <tr>
            <td colSpan={2} style={{ padding: "3px 2px" }}>Full Name</td>
            <td style={{ padding: "3px 0", textAlign: "center" }}>:</td>
            <td colSpan={2} style={{ padding: "3px 2px" }}>
              <strong>{data.patient.full_name}</strong>
            </td>
          </tr>
          <tr>
            <td colSpan={2} style={{ padding: "3px 2px" }}>Father&apos;s Name</td>
            <td style={{ padding: "3px 0", textAlign: "center" }}>:</td>
            <td colSpan={2} style={{ padding: "3px 2px" }}>{data.patient.father_name}</td>
          </tr>
          <tr>
            <td colSpan={2} style={{ padding: "3px 2px" }}>Mother&apos;s Name</td>
            <td style={{ padding: "3px 0", textAlign: "center" }}>:</td>
            <td colSpan={2} style={{ padding: "3px 2px" }}>{data.patient.mother_name}</td>
          </tr>
          <tr>
            <td colSpan={2} style={{ padding: "3px 2px" }}>Passport No</td>
            <td style={{ padding: "3px 0", textAlign: "center" }}>:</td>
            <td colSpan={2} style={{ padding: "3px 2px" }}>{data.patient.passport_no}</td>
          </tr>
          <tr>
            <td colSpan={2} style={{ padding: "3px 2px" }}>Date of Birth</td>
            <td style={{ padding: "3px 0", textAlign: "center" }}>:</td>
            <td style={{ padding: "3px 2px" }}>{data.patient.dob}</td>
            <td style={{ padding: "3px 2px", whiteSpace: "nowrap" }}>
              Sex : {data.patient.gender}
            </td>
          </tr>
          <tr>
            <td colSpan={2} style={{ padding: "3px 2px" }}>Agency</td>
            <td style={{ padding: "3px 0", textAlign: "center" }}>:</td>
            <td colSpan={2} style={{ padding: "3px 2px" }}>{data.case.agency}</td>
          </tr>
        </tbody>
      </table>

      {/* Dual Laboratory Investigations & Physical Examination Table */}
      <table
        style={{
          width: "100%",
          tableLayout: "fixed",
          borderCollapse: "collapse",
          marginTop: "22px",
        }}
      >
        <colgroup>
          <col style={{ width: "17%" }} />
          <col style={{ width: "20%" }} />
          <col style={{ width: "18%" }} />
          <col style={{ width: "4%" }} />
          <col style={{ width: "21%" }} />
          <col style={{ width: "20%" }} />
        </colgroup>
        <tbody>
          <tr>
            <td colSpan={3} className="a4-pretest-head">
              LABORATORY INVESTIGATIONS
            </td>
            <td>&nbsp;</td>
            <td colSpan={2} className="a4-pretest-head">
              PHYSICAL EXAMINATION
            </td>
          </tr>
          <tr>
            <td rowSpan={4} className="a4-pretest-head">
              SEROLOGY
            </td>
            <td className="a4-pretest-cell">HBsAg</td>
            <td className="a4-pretest-cell">{data.vitals_and_lab.hbsag}</td>
            <td>&nbsp;</td>
            <td className="a4-pretest-cell">Height</td>
            <td className="a4-pretest-cell">
              {data.vitals_and_lab.height_cm ? `${data.vitals_and_lab.height_cm} cm` : ""}
            </td>
          </tr>
          <tr>
            <td className="a4-pretest-cell">VDRL</td>
            <td className="a4-pretest-cell">{data.vitals_and_lab.vdrl}</td>
            <td>&nbsp;</td>
            <td className="a4-pretest-cell">Weight</td>
            <td className="a4-pretest-cell">
              {data.vitals_and_lab.weight_kg ? `${data.vitals_and_lab.weight_kg} kg` : ""}
            </td>
          </tr>
          <tr>
            <td className="a4-pretest-cell">TPHA</td>
            <td className="a4-pretest-cell">{data.vitals_and_lab.tpha}</td>
            <td>&nbsp;</td>
            <td className="a4-pretest-cell">Pulse</td>
            <td className="a4-pretest-cell">
              {data.vitals_and_lab.pulse_bpm ? `${data.vitals_and_lab.pulse_bpm} bpm` : ""}
            </td>
          </tr>
          <tr>
            <td className="a4-pretest-cell">Blood Group</td>
            <td className="a4-pretest-cell">{data.vitals_and_lab.blood_group}</td>
            <td>&nbsp;</td>
            <td className="a4-pretest-cell" style={{ whiteSpace: "nowrap" }}>
              Blood Pressure (BP)
            </td>
            <td className="a4-pretest-cell">
              {data.vitals_and_lab.bp ? `${data.vitals_and_lab.bp} mm of Hg` : ""}
            </td>
          </tr>
          <tr>
            <td colSpan={3} style={{ border: "0px" }}>&nbsp;</td>
            <td style={{ border: "0px" }}>&nbsp;</td>
            <td className="a4-pretest-cell">Heart</td>
            <td className="a4-pretest-cell">NAD</td>
          </tr>
          <tr>
            <td rowSpan={2} className="a4-pretest-head">
              BIOCHEMICAL
            </td>
            <td className="a4-pretest-cell">S. Bilirubin</td>
            <td className="a4-pretest-cell">
              {data.vitals_and_lab.s_bilirubin ? `${data.vitals_and_lab.s_bilirubin} mg/dl` : ""}
            </td>
            <td>&nbsp;</td>
            <td className="a4-pretest-cell">Liver</td>
            <td className="a4-pretest-cell">NORMAL</td>
          </tr>
          <tr>
            <td className="a4-pretest-cell">Sugar Random</td>
            <td className="a4-pretest-cell">
              {data.vitals_and_lab.rbs ? `${data.vitals_and_lab.rbs} mmol/L` : ""}
            </td>
            <td>&nbsp;</td>
            <td className="a4-pretest-cell">Spleen</td>
            <td className="a4-pretest-cell">NORMAL</td>
          </tr>
          <tr>
            <td colSpan={3} style={{ border: "0px" }}>&nbsp;</td>
            <td style={{ border: "0px" }}>&nbsp;</td>
            <td className="a4-pretest-cell">Eye (LT)</td>
            <td className="a4-pretest-cell">6/6</td>
          </tr>
          <tr>
            <td rowSpan={3} className="a4-pretest-head">
              HEMATOLOGY
            </td>
            <td rowSpan={3} className="a4-pretest-cell">
              Hemoglobin
            </td>
            <td rowSpan={3} className="a4-pretest-cell">
              {data.vitals_and_lab.haemoglobin ? `${data.vitals_and_lab.haemoglobin} mg/dl` : ""}
            </td>
            <td>&nbsp;</td>
            <td className="a4-pretest-cell">Eye (RT)</td>
            <td className="a4-pretest-cell">6/6</td>
          </tr>
          <tr>
            <td>&nbsp;</td>
            <td className="a4-pretest-cell">ENT</td>
            <td className="a4-pretest-cell">NAD</td>
          </tr>
          <tr>
            <td>&nbsp;</td>
            <td className="a4-pretest-cell">Skin</td>
            <td className="a4-pretest-cell">CLEAR</td>
          </tr>
          <tr>
            <td colSpan={3} style={{ border: "0px" }}>&nbsp;</td>
            <td style={{ border: "0px" }}>&nbsp;</td>
            <td className="a4-pretest-cell">Physical Condition</td>
            <td className="a4-pretest-cell">NORMAL</td>
          </tr>
          <tr>
            <td className="a4-pretest-head">URINE</td>
            <td className="a4-pretest-cell">Pregnancy Test</td>
            <td className="a4-pretest-cell">{data.vitals_and_lab.pregnancy}</td>
            <td>&nbsp;</td>
            <td className="a4-pretest-cell">Chest P/A View</td>
            <td className="a4-pretest-cell">{data.vitals_and_lab.chest_xray}</td>
          </tr>
        </tbody>
      </table>

      {/* Result Summary & Doctor Signature Footer */}
      <table
        style={{
          width: "100%",
          tableLayout: "fixed",
          borderCollapse: "collapse",
          marginTop: "28px",
          fontSize: "12px",
        }}
      >
        <colgroup>
          <col style={{ width: "55%" }} />
          <col style={{ width: "45%" }} />
        </colgroup>
        <tbody>
          <tr>
            <td style={{ textAlign: "center", verticalAlign: "top" }}>
              <div>This Person is Found Medically,</div>
              <div
                style={{
                  border: "1px solid #000",
                  width: "130px",
                  margin: "8px auto",
                  padding: "3px 8px",
                  fontSize: "16px",
                  fontWeight: 700,
                  color: "#003300",
                  textAlign: "center",
                }}
              >
                {data.case.medical_status}
              </div>
              <div>For the above mentioned tests</div>
            </td>
            <td
              style={{
                textAlign: "center",
                verticalAlign: "bottom",
                paddingBottom: "4px",
                fontWeight: 700,
              }}
            >
              <u>Doctor&apos;s Signature</u>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
