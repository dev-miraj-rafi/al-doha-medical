import type { IssuedReportSnapshotV1 } from "@aldoha/shared";
import { InlineCode128Barcode, InlineQrCode } from "./BarcodeAndQr";
import { LetterheadBanner } from "./LetterheadBanner";

function mediaUrl(versionId: string | null): string | null {
  return versionId ? `/api/attachments/versions/${versionId}/content` : null;
}

export function OnlineReportTemplate({
  data,
  withSign,
}: {
  data: IssuedReportSnapshotV1;
  withSign: boolean;
}) {
  const photoSrc = mediaUrl(data.media_versions.photo_version_id);
  const fingerSrc = mediaUrl(data.media_versions.fingerprint_version_id);
  const xraySrc = mediaUrl(data.media_versions.xray_version_id);

  const photoW = withSign ? 100 : 120;
  const photoH = withSign ? 120 : 140;

  return (
    <div style={{ fontSize: "9px", fontFamily: "Helvetica, Arial, sans-serif", color: "#000" }}>
      <table
        width="95%"
        align="center"
        cellPadding={0}
        cellSpacing={0}
        style={{ borderCollapse: "collapse", margin: "0 auto" }}
      >
        <tbody>
          <tr>
            <td height={28} align="center">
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

      <div style={{ height: "10px" }} />

      <table
        width="25%"
        align="center"
        style={{ border: "1px solid black", borderCollapse: "collapse", margin: "0 auto" }}
      >
        <tbody>
          <tr>
            <td align="center" style={{ border: "1px solid black", fontSize: "16px", padding: "2px 6px" }}>
              MEDICAL REPORT
            </td>
          </tr>
        </tbody>
      </table>

      <div style={{ height: "10px" }} />

      {/* Top ID, Barcode, Dates & QR */}
      <table
        width="95%"
        align="center"
        cellPadding={0}
        cellSpacing={0}
        style={{ borderCollapse: "collapse", margin: "0 auto", fontSize: "10px", fontWeight: "bold" }}
      >
        <tbody>
          <tr>
            <td width="13%" height={18} align="left">REG. NO. :</td>
            <td width="33%" align="left">{data.case.reg_no}</td>
            <td width="15%" align="left">REG. Date :</td>
            <td width="21%" align="left">{data.case.reg_date}</td>
            <td width="18%" rowSpan={2} align="left">
              <InlineQrCode value={data.verification.qr_url} />
            </td>
          </tr>
          <tr>
            <td height={55} align="left">&nbsp;</td>
            <td align="left" valign="top">
              <InlineCode128Barcode value={data.case.reg_no} />
            </td>
            <td width="15%" align="left" valign="top">Expiry Date :</td>
            <td width="21%" align="left" valign="top">{data.case.expiry_date}</td>
          </tr>
        </tbody>
      </table>

      {/* Patient Bio + Photo + Fingerprint */}
      <table
        width="95%"
        align="center"
        cellPadding={1}
        cellSpacing={0}
        style={{ borderCollapse: "collapse", margin: "0 auto", fontSize: "10px" }}
      >
        <tbody>
          <tr>
            <td width="13%" style={{ border: "1px solid black", paddingLeft: "4px" }}>Name</td>
            <td colSpan={4} style={{ border: "1px solid black", paddingLeft: "4px" }}>
              <strong>{data.patient.full_name}</strong>
            </td>
            <td width="20%" align="center" rowSpan={8} style={{ border: "0px" }}>
              {photoSrc ? (
                <img
                  src={photoSrc}
                  alt="Passenger Photo"
                  width={photoW}
                  height={photoH}
                  style={{ width: `${photoW}px`, height: `${photoH}px`, objectFit: "cover" }}
                />
              ) : (
                <div style={{ width: `${photoW}px`, height: `${photoH}px`, margin: "0 auto" }} />
              )}
            </td>
          </tr>
          <tr>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>Country Name</td>
            <td width="17%" style={{ border: "1px solid black", paddingLeft: "4px" }}>
              {data.case.country}
            </td>
            <td width="13%" rowSpan={5} align="center" style={{ border: "1px solid black" }}>
              {fingerSrc ? (
                <img
                  src={fingerSrc}
                  alt="Fingerprint"
                  width={86}
                  height={84}
                  style={{ width: "86px", height: "84px", objectFit: "contain" }}
                />
              ) : (
                <div style={{ width: "86px", height: "84px" }} />
              )}
            </td>
            <td width="15%" style={{ border: "1px solid black", paddingLeft: "4px" }}>Passport No.</td>
            <td width="22%" style={{ border: "1px solid black", paddingLeft: "4px" }}>
              {data.patient.passport_no}
            </td>
          </tr>
          <tr>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>Age</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>
              {data.patient.age_years !== null ? `${data.patient.age_years}  Yrs` : ""}
            </td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>Date of Birth</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>{data.patient.dob}</td>
          </tr>
          <tr>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>Marital Status</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>
              {data.patient.marital_status}
            </td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>Religion</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>{data.patient.religion}</td>
          </tr>
          <tr>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>Issue Date</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>{data.patient.issue_date}</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>Issue Place</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>{data.patient.issue_place}</td>
          </tr>
          <tr>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>Nationality</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>{data.patient.nationality}</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>Gender</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>{data.patient.gender}</td>
          </tr>
          <tr>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>Company Name</td>
            <td colSpan={2} style={{ border: "1px solid black", paddingLeft: "4px" }}>
              {data.case.company}
            </td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>Height</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>
              {data.vitals_and_lab.height_cm ? `${data.vitals_and_lab.height_cm}  cm` : ""}
            </td>
          </tr>
          <tr>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>Agency</td>
            <td colSpan={2} style={{ border: "1px solid black", paddingLeft: "4px" }}>
              {data.case.agency}
            </td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>Weight</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>
              {data.vitals_and_lab.weight_kg ? `${data.vitals_and_lab.weight_kg}  kg` : ""}
            </td>
          </tr>
        </tbody>
      </table>

      {/* History & Consent (D-03 typos corrected) */}
      <table
        width="95%"
        align="center"
        cellPadding={0}
        cellSpacing={0}
        style={{ borderCollapse: "collapse", margin: "0 auto" }}
      >
        <tbody>
          <tr>
            <td valign="middle" height={50} style={{ fontSize: "9px", lineHeight: "1.35" }}>
              History of past illness : 1) Allergy : <strong>ABSENT</strong> 2) Psychiatric and
              neurological disorders (Epilepsy, depression) : <strong>ABSENT</strong> 3) Others :{" "}
              <strong>NAD</strong>
              <br />
              I hereby permit the AL DOHA MEDICAL CENTER and the undersigned physician to furnish
              such information the company may need pertaining to my health status and pertinent
              and medical findings and do hereby release them from any and all legal responsibility
              by doing so. I also certify that my medical history contained above is true and false
              statement will disqualify me from my employment benefits and claim.
            </td>
          </tr>
        </tbody>
      </table>

      {/* Dual Medical Exam & Lab Investigation Table */}
      <table
        width="95%"
        align="center"
        cellPadding={1}
        cellSpacing={0}
        style={{ borderCollapse: "collapse", margin: "0 auto", fontSize: "10px" }}
      >
        <tbody>
          <tr>
            <td colSpan={4} align="center" style={{ border: "1px solid black", fontSize: "9px", fontWeight: "bold" }}>
              MEDICAL EXAMINATION
            </td>
            <td colSpan={2}>&nbsp;</td>
            <td colSpan={2} align="center" style={{ border: "1px solid black", fontSize: "10px", fontWeight: "bold" }}>
              LABORATORY INVESTIGATION
            </td>
          </tr>
          <tr>
            <td colSpan={2} align="center" style={{ border: "1px solid black", fontSize: "9px", fontWeight: "bold" }}>
              TYPE OF EXAMINATION
            </td>
            <td colSpan={2} align="center" style={{ border: "1px solid black", fontSize: "9px", fontWeight: "bold" }}>
              RESULTS
            </td>
            <td colSpan={2}>&nbsp;</td>
            <td width="32%" align="center" style={{ border: "1px solid black", fontSize: "9px", fontWeight: "bold" }}>
              TYPE OF LAB INVESTIGATION
            </td>
            <td width="14%" align="center" style={{ border: "1px solid black", fontSize: "9px", fontWeight: "bold" }}>
              RESULT
            </td>
          </tr>
          <tr>
            <td colSpan={2} rowSpan={2} align="center" style={{ border: "1px solid black", fontSize: "9px", fontWeight: "bold" }}>
              EYE Visual Acuity
            </td>
            <td width="6%" align="center" style={{ border: "1px solid black", fontSize: "9px" }}>RT</td>
            <td width="14%" align="center" style={{ border: "1px solid black", fontSize: "9px" }}>6/6</td>
            <td colSpan={2}>&nbsp;</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>SUGAR</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>{data.vitals_and_lab.sugar}</td>
          </tr>
          <tr>
            <td align="center" style={{ border: "1px solid black" }}>LT</td>
            <td align="center" style={{ border: "1px solid black" }}>6/6</td>
            <td colSpan={2}>&nbsp;</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>ALBUMIN</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>{data.vitals_and_lab.albumin}</td>
          </tr>
          <tr>
            <td colSpan={2} rowSpan={2} align="center" style={{ border: "1px solid black", fontWeight: "bold" }}>
              EAR
            </td>
            <td align="center" style={{ border: "1px solid black" }}>RT</td>
            <td align="center" style={{ border: "1px solid black" }}>NAD</td>
            <td colSpan={2}>&nbsp;</td>
            <td colSpan={2} align="center" style={{ border: "1px solid black", fontWeight: "bold" }}>
              BLOOD-CBC &amp; GROUPING
            </td>
          </tr>
          <tr>
            <td align="center" style={{ border: "1px solid black" }}>LT</td>
            <td align="center" style={{ border: "1px solid black" }}>NAD</td>
            <td colSpan={2}>&nbsp;</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>MALARIA</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>{data.vitals_and_lab.malaria}</td>
          </tr>
          <tr>
            <td colSpan={4} align="center" style={{ border: "1px solid black", fontWeight: "bold" }}>
              SYSTEMIC EXAM : CARDIO - VASCULAR
            </td>
            <td colSpan={2}>&nbsp;</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>MICROFILARIA</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>{data.vitals_and_lab.microfilaria}</td>
          </tr>
          <tr>
            <td colSpan={2} style={{ border: "1px solid black", paddingLeft: "4px" }}>B.P</td>
            <td colSpan={2} style={{ border: "1px solid black", paddingLeft: "4px" }}>
              {data.vitals_and_lab.bp ? `${data.vitals_and_lab.bp} mm of Hg` : ""}
            </td>
            <td colSpan={2}>&nbsp;</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>BLOOD GROUP</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>{data.vitals_and_lab.blood_group}</td>
          </tr>
          <tr>
            <td colSpan={2} style={{ border: "1px solid black", paddingLeft: "4px" }}>HEART</td>
            <td colSpan={2} style={{ border: "1px solid black", paddingLeft: "4px" }}>NAD</td>
            <td colSpan={2}>&nbsp;</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>HEMOGLOBIN</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>
              {data.vitals_and_lab.haemoglobin ? `${data.vitals_and_lab.haemoglobin}  gm/dl` : ""}
            </td>
          </tr>
          <tr>
            <td colSpan={4} align="center" style={{ border: "1px solid black", fontWeight: "bold" }}>
              RESPIRATORY EXAM
            </td>
            <td colSpan={2}>&nbsp;</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>R.B.S / F.B.S</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>
              {data.vitals_and_lab.rbs ? `${data.vitals_and_lab.rbs}  mmol/L` : ""}
            </td>
          </tr>
          <tr>
            <td colSpan={2} style={{ border: "1px solid black", paddingLeft: "4px" }}>LUNGS</td>
            <td colSpan={2} style={{ border: "1px solid black", paddingLeft: "4px" }}>NAD</td>
            <td colSpan={2}>&nbsp;</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>S. BILIRUBIN</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>
              {data.vitals_and_lab.s_bilirubin ? `${data.vitals_and_lab.s_bilirubin}  mg/dl` : ""}
            </td>
          </tr>
          <tr>
            <td colSpan={2} style={{ border: "1px solid black", paddingLeft: "4px" }}>
              GASTROINTESTINAL ABDOMEN
            </td>
            <td colSpan={2} style={{ border: "1px solid black", paddingLeft: "4px" }}>NAD</td>
            <td colSpan={2}>&nbsp;</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>SGPT</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>
              {data.vitals_and_lab.sgpt ? `${data.vitals_and_lab.sgpt}  U/L` : ""}
            </td>
          </tr>
          <tr>
            <td colSpan={4} align="center" style={{ border: "1px solid black", fontWeight: "bold" }}>
              OTHERS
            </td>
            <td colSpan={2}>&nbsp;</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>SGOT</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>
              {data.vitals_and_lab.sgot ? `${data.vitals_and_lab.sgot}  U/L` : ""}
            </td>
          </tr>
          <tr>
            <td colSpan={2} style={{ border: "1px solid black", paddingLeft: "4px" }}>HERNIA</td>
            <td colSpan={2} style={{ border: "1px solid black", paddingLeft: "4px" }}>ABSENT</td>
            <td colSpan={2}>&nbsp;</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>CREATININE</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>
              {data.vitals_and_lab.creatinine ? `${data.vitals_and_lab.creatinine}  mg/dl` : ""}
            </td>
          </tr>
          <tr>
            <td colSpan={2} style={{ border: "1px solid black", paddingLeft: "4px" }}>VARICOSE VEINS</td>
            <td colSpan={2} style={{ border: "1px solid black", paddingLeft: "4px" }}>ABSENT</td>
            <td colSpan={2}>&nbsp;</td>
            <td colSpan={2} align="center" style={{ border: "1px solid black", fontWeight: "bold" }}>
              BLOOD-ELISA &amp; SEROLOGY
            </td>
          </tr>
          <tr>
            <td colSpan={2} style={{ border: "1px solid black", paddingLeft: "4px" }}>DEFORMITIES</td>
            <td colSpan={2} style={{ border: "1px solid black", paddingLeft: "4px" }}>ABSENT</td>
            <td colSpan={2}>&nbsp;</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>HIV I &amp; HIV II</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>{data.vitals_and_lab.hiv}</td>
          </tr>
          <tr>
            <td colSpan={2} style={{ border: "1px solid black", paddingLeft: "4px" }}>SKIN</td>
            <td colSpan={2} style={{ border: "1px solid black", paddingLeft: "4px" }}>NAD</td>
            <td colSpan={2}>&nbsp;</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>HBsAg</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>{data.vitals_and_lab.hbsag}</td>
          </tr>
          <tr>
            <td colSpan={2} style={{ border: "1px solid black", paddingLeft: "4px" }}>C.N.S</td>
            <td colSpan={2} style={{ border: "1px solid black", paddingLeft: "4px" }}>NAD</td>
            <td colSpan={2}>&nbsp;</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>ANTI HCV</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>{data.vitals_and_lab.anti_hcv}</td>
          </tr>
          <tr>
            <td colSpan={2} style={{ border: "1px solid black", paddingLeft: "4px" }}>EXTREMITIES</td>
            <td colSpan={2} style={{ border: "1px solid black", paddingLeft: "4px" }}>NAD</td>
            <td colSpan={2}>&nbsp;</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>VDRL</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>{data.vitals_and_lab.vdrl}</td>
          </tr>
          <tr>
            <td colSpan={2} style={{ border: "1px solid black", paddingLeft: "4px" }}>PHYSICAL CONDITION</td>
            <td colSpan={2} style={{ border: "1px solid black", paddingLeft: "4px" }}>NAD</td>
            <td colSpan={2}>&nbsp;</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>TPHA</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>{data.vitals_and_lab.tpha}</td>
          </tr>
          <tr>
            <td colSpan={4} align="center" style={{ border: "1px solid black", fontWeight: "bold" }}>
              X-RAY CONDITION
            </td>
            <td colSpan={2}>&nbsp;</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>PREGNANCY TEST</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>{data.vitals_and_lab.pregnancy}</td>
          </tr>
          <tr>
            <td width="14%" style={{ border: "1px solid black", paddingLeft: "4px" }}>CHEST X-RAY</td>
            <td colSpan={3} style={{ border: "1px solid black", paddingLeft: "4px" }}>
              {data.vitals_and_lab.chest_xray}
            </td>
            <td colSpan={2}>&nbsp;</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>OPIATES</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>{data.vitals_and_lab.opiates}</td>
          </tr>
          <tr>
            <td colSpan={4} rowSpan={2} style={{ border: "1px solid black", padding: "3px 4px" }}>
              Dear Sir/Madam, Mentioned above is the medical report for Mr./Mrs.{" "}
              <strong>{data.patient.full_name}</strong> Who is{" "}
              <strong>{data.case.medical_status}</strong> by above mentioned details
            </td>
            <td colSpan={2}>&nbsp;</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>AMPHETAMINE</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>{data.vitals_and_lab.amphetamine}</td>
          </tr>
          <tr>
            <td colSpan={2}>&nbsp;</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>CANNABINOIDS</td>
            <td style={{ border: "1px solid black", paddingLeft: "4px" }}>{data.vitals_and_lab.cannabinoids}</td>
          </tr>

          {withSign ? (
            <>
              <tr>
                <td colSpan={4} valign="top" style={{ border: "1px solid black", paddingLeft: "4px" }}>
                  Remarks : {data.case.remarks}
                </td>
                <td colSpan={2}>&nbsp;</td>
                <td style={{ border: "1px solid black", paddingLeft: "4px" }}>LEPROSY</td>
                <td style={{ border: "1px solid black", paddingLeft: "4px" }}>{data.vitals_and_lab.leprosy}</td>
              </tr>
              <tr>
                <td colSpan={4}>&nbsp;</td>
                <td colSpan={2}>&nbsp;</td>
                <td rowSpan={2} align="left">
                  {xraySrc && (
                    <img
                      src={xraySrc}
                      alt="Chest X-Ray"
                      width={110}
                      height={100}
                      style={{ width: "110px", height: "100px", objectFit: "contain" }}
                    />
                  )}
                </td>
                <td rowSpan={2} align="left">
                  <img
                    src={`/api/print/branding/${encodeURIComponent(data.branding.doctor_sign_key)}`}
                    alt="Doctor Signature"
                    width={190}
                    height={80}
                    style={{ width: "190px", height: "80px", objectFit: "contain" }}
                  />
                </td>
              </tr>
              <tr>
                <td colSpan={4} align="center" valign="top">
                  <img
                    src={`/api/print/branding/${encodeURIComponent(data.branding.office_seal_key)}`}
                    alt="Office Seal"
                    width={100}
                    height={70}
                    style={{ width: "100px", height: "70px", objectFit: "contain" }}
                  />
                </td>
                <td colSpan={2}>&nbsp;</td>
              </tr>
            </>
          ) : (
            <tr>
              <td colSpan={4} valign="top" style={{ border: "1px solid black", paddingLeft: "4px" }}>
                Remarks : {data.case.remarks}
              </td>
              <td colSpan={2}>&nbsp;</td>
              <td align="left" style={{ paddingTop: "4px" }}>
                {xraySrc && (
                  <img
                    src={xraySrc}
                    alt="Chest X-Ray"
                    width={110}
                    height={100}
                    style={{ width: "110px", height: "100px", objectFit: "contain" }}
                  />
                )}
              </td>
              <td align="left" valign="bottom" style={{ paddingTop: "32px" }}>
                ......................................
                <br />
                <strong>Doctor&apos;s Signature</strong>
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
