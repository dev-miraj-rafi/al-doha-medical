import { useEffect, useRef, useState } from "react";
import JsBarcode from "jsbarcode";
import QRCode from "qrcode";

export interface PublicReportMedia {
  letterheadUrl: string;
  photoUrl: string | null;
  fingerprintUrl: string | null;
  xrayUrl: string | null;
  doctorSignUrl: string | null;
  officeSealUrl: string | null;
}

export interface PublicReportPayload {
  branding: {
    clinic_name: string;
    clinic_address: string;
  };
  case: {
    reg_no: string;
    reg_date: string;
    exam_date: string;
    expiry_date: string;
    country: string;
    company: string;
    agency: string;
    medical_status: string;
    remarks: string;
  };
  patient: {
    full_name: string;
    father_name: string;
    mother_name: string;
    passport_no: string;
    dob: string;
    age_years: number | null;
    gender: string;
    marital_status: string;
    religion: string;
    nationality: string;
    issue_date: string;
    issue_place: string;
  };
  vitals_and_lab: {
    height_cm: string;
    weight_kg: string;
    bp: string;
    pulse_bpm: string;
    chest_xray: string;
    sugar: string;
    albumin: string;
    malaria: string;
    microfilaria: string;
    blood_group: string;
    haemoglobin: string;
    rbs: string;
    s_bilirubin: string;
    sgpt: string;
    sgot: string;
    creatinine: string;
    hiv: string;
    hbsag: string;
    anti_hcv: string;
    vdrl: string;
    tpha: string;
    pregnancy: string;
    opiates: string;
    amphetamine: string;
    cannabinoids: string;
    leprosy: string;
  };
  verification: {
    qr_url: string;
  };
}

export interface PublicReportCheckResponse {
  found: boolean;
  status: "VALID" | "EXPIRED" | "REVOKED" | "NOT_FOUND" | "INVALID_INPUT";
  reportFormat?: "ONLINE_QR" | "ONLINE_SIGN";
  reg_no?: string;
  patient_name?: string;
  passport_no?: string;
  destination_country?: string;
  medical_status?: string;
  reg_date?: string;
  expiry_date?: string;
  center_name?: string;
  media?: PublicReportMedia;
  report?: PublicReportPayload;
  error?: string;
}

function InlineCode128Barcode({ value }: { value: string }) {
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

function InlineQrCode({ value }: { value: string }) {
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

export function PublicOnlineReport({
  report,
  media,
  withSign,
}: {
  report: PublicReportPayload;
  media: PublicReportMedia;
  withSign: boolean;
}) {
  const [letterheadFailed, setLetterheadFailed] = useState(false);

  const photoW = withSign ? 102 : 118;
  const photoH = withSign ? 122 : 138;

  return (
    <div className="overflow-x-auto pb-2">
      <div className="public-a4-print-root public-a4-sheet mx-auto rounded-lg border border-slate-300 shadow-lg">
        <div style={{ fontSize: "9.2px", fontFamily: "Helvetica, Arial, sans-serif", color: "#000" }}>
          {/* Unified House-82 Letterhead Banner */}
          <div style={{ marginBottom: "6px" }}>
            {!letterheadFailed ? (
              <img
                src={media.letterheadUrl}
                alt={report.branding.clinic_name}
                onError={() => setLetterheadFailed(true)}
                style={{ width: "100%", height: "auto", display: "block" }}
              />
            ) : (
              <div
                style={{
                  textAlign: "center",
                  borderBottom: "2px solid #0047AB",
                  paddingBottom: "8px",
                }}
              >
                <div style={{ fontSize: "20px", fontWeight: 800, color: "#0047AB" }}>
                  {report.branding.clinic_name}
                </div>
                <div style={{ fontSize: "10.5px", marginTop: "2px", color: "#1e293b" }}>
                  {report.branding.clinic_address}
                </div>
              </div>
            )}
          </div>

          {/* Centered Bordered Title Box */}
          <div style={{ textAlign: "center", marginBottom: "6px" }}>
            <span
              style={{
                display: "inline-block",
                border: "1px solid #000",
                padding: "2.5px 24px",
                fontSize: "15.5px",
                fontWeight: 500,
                letterSpacing: "0.3px",
                lineHeight: 1.2,
              }}
            >
              MEDICAL REPORT
            </span>
          </div>

          {/* Top Meta, Barcode & Verification QR */}
          <table
            style={{
              width: "100%",
              tableLayout: "fixed",
              borderCollapse: "collapse",
              marginBottom: "5px",
              fontSize: "9.8px",
              fontWeight: 700,
            }}
          >
            <colgroup>
              <col style={{ width: "13%" }} />
              <col style={{ width: "34%" }} />
              <col style={{ width: "14%" }} />
              <col style={{ width: "20%" }} />
              <col style={{ width: "19%" }} />
            </colgroup>
            <tbody>
              <tr>
                <td style={{ padding: "1px 0", textAlign: "left", verticalAlign: "top" }}>
                  REG. NO. :
                </td>
                <td style={{ padding: "1px 0", textAlign: "left", verticalAlign: "top" }}>
                  {report.case.reg_no}
                </td>
                <td style={{ padding: "1px 0", textAlign: "left", verticalAlign: "top" }}>
                  REG. Date :
                </td>
                <td style={{ padding: "1px 0", textAlign: "left", verticalAlign: "top" }}>
                  {report.case.reg_date}
                </td>
                <td rowSpan={2} style={{ textAlign: "center", verticalAlign: "top", padding: 0 }}>
                  <div style={{ display: "flex", justifyContent: "center" }}>
                    <InlineQrCode value={report.verification.qr_url} />
                  </div>
                </td>
              </tr>
              <tr>
                <td style={{ height: "62px" }}>&nbsp;</td>
                <td style={{ paddingTop: "6px", textAlign: "left", verticalAlign: "top" }}>
                  <InlineCode128Barcode value={report.case.reg_no} />
                </td>
                <td style={{ paddingTop: "6px", textAlign: "left", verticalAlign: "top" }}>
                  Expiry Date :
                </td>
                <td style={{ paddingTop: "6px", textAlign: "left", verticalAlign: "top" }}>
                  {report.case.expiry_date}
                </td>
              </tr>
            </tbody>
          </table>

          {/* Patient Bio Grid + Fingerprint + Passenger Photo */}
          <div style={{ display: "flex", alignItems: "flex-start", gap: "12px", width: "100%" }}>
            <table
              style={{
                flex: "1 1 auto",
                width: "100%",
                tableLayout: "fixed",
                borderCollapse: "collapse",
              }}
            >
              <colgroup>
                <col style={{ width: "16%" }} />
                <col style={{ width: "21%" }} />
                <col style={{ width: "17%" }} />
                <col style={{ width: "18%" }} />
                <col style={{ width: "28%" }} />
              </colgroup>
              <tbody>
                <tr>
                  <td className="a4-online-cell">Name</td>
                  <td colSpan={4} className="a4-online-cell">
                    <strong>{report.patient.full_name}</strong>
                  </td>
                </tr>
                <tr>
                  <td className="a4-online-cell">Country Name</td>
                  <td className="a4-online-cell">{report.case.country}</td>
                  <td
                    rowSpan={5}
                    className="a4-online-cell"
                    style={{ textAlign: "center", padding: "2px" }}
                  >
                    {media.fingerprintUrl ? (
                      <img
                        src={media.fingerprintUrl}
                        alt="Fingerprint"
                        width={82}
                        height={88}
                        style={{
                          width: "82px",
                          height: "88px",
                          objectFit: "contain",
                          display: "block",
                          margin: "0 auto",
                        }}
                      />
                    ) : (
                      <div style={{ width: "82px", height: "88px", margin: "0 auto" }} />
                    )}
                  </td>
                  <td className="a4-online-cell">Passport No.</td>
                  <td className="a4-online-cell">{report.patient.passport_no}</td>
                </tr>
                <tr>
                  <td className="a4-online-cell">Age</td>
                  <td className="a4-online-cell">
                    {report.patient.age_years !== null ? `${report.patient.age_years}  Yrs` : ""}
                  </td>
                  <td className="a4-online-cell">Date of Birth</td>
                  <td className="a4-online-cell">{report.patient.dob}</td>
                </tr>
                <tr>
                  <td className="a4-online-cell">Marital Status</td>
                  <td className="a4-online-cell">{report.patient.marital_status}</td>
                  <td className="a4-online-cell">Religion</td>
                  <td className="a4-online-cell">{report.patient.religion}</td>
                </tr>
                <tr>
                  <td className="a4-online-cell">Issue Date</td>
                  <td className="a4-online-cell">{report.patient.issue_date}</td>
                  <td className="a4-online-cell">Issue Place</td>
                  <td className="a4-online-cell">{report.patient.issue_place}</td>
                </tr>
                <tr>
                  <td className="a4-online-cell">Nationality</td>
                  <td className="a4-online-cell">{report.patient.nationality}</td>
                  <td className="a4-online-cell">Gender</td>
                  <td className="a4-online-cell">{report.patient.gender}</td>
                </tr>
                <tr>
                  <td className="a4-online-cell">Company Name</td>
                  <td colSpan={2} className="a4-online-cell">
                    {report.case.company}
                  </td>
                  <td className="a4-online-cell">Height</td>
                  <td className="a4-online-cell">
                    {report.vitals_and_lab.height_cm
                      ? `${report.vitals_and_lab.height_cm}  cm`
                      : ""}
                  </td>
                </tr>
                <tr>
                  <td className="a4-online-cell">Agency</td>
                  <td colSpan={2} className="a4-online-cell">
                    {report.case.agency}
                  </td>
                  <td className="a4-online-cell">Weight</td>
                  <td className="a4-online-cell">
                    {report.vitals_and_lab.weight_kg
                      ? `${report.vitals_and_lab.weight_kg}  kg`
                      : ""}
                  </td>
                </tr>
              </tbody>
            </table>

            <div
              style={{
                width: "122px",
                flexShrink: 0,
                display: "flex",
                justifyContent: "center",
                alignSelf: withSign ? "center" : "flex-start",
                paddingTop: withSign ? "0px" : "2px",
              }}
            >
              {media.photoUrl ? (
                <img
                  src={media.photoUrl}
                  alt="Passenger Photo"
                  width={photoW}
                  height={photoH}
                  style={{
                    width: `${photoW}px`,
                    height: `${photoH}px`,
                    objectFit: "contain",
                    backgroundColor: "#ffffff",
                    display: "block",
                  }}
                />
              ) : (
                <div style={{ width: `${photoW}px`, height: `${photoH}px` }} />
              )}
            </div>
          </div>

          {/* History & Consent */}
          <div
            style={{
              margin: "5px 0 6px 0",
              fontSize: "8.6px",
              lineHeight: 1.32,
              color: "#000",
            }}
          >
            History of past illness : 1) Allergy : <strong>ABSENT</strong> 2) Psychiatric and
            neurological disorders (Epilepsy, depression) : <strong>ABSENT</strong> 3) Others :{" "}
            <strong>NAD</strong>
            <br />
            I hereby permit the AL DOHA MEDICAL CENTER and the undersigned physician to furnish
            such information the company may need pertaining to my health status and pertinent and
            medical findings and do hereby release them from any and all legal responsibility by
            doing so. I also certify that my medical history contained above is true and false
            statement will disqualify me from my employment benefits and claim.
          </div>

          {/* Dual Medical Examination & Laboratory Investigation Table */}
          <table
            style={{
              width: "100%",
              tableLayout: "fixed",
              borderCollapse: "collapse",
            }}
          >
            <colgroup>
              <col style={{ width: "16%" }} />
              <col style={{ width: "14%" }} />
              <col style={{ width: "6%" }} />
              <col style={{ width: "13%" }} />
              <col style={{ width: "2%" }} />
              <col style={{ width: "31%" }} />
              <col style={{ width: "18%" }} />
            </colgroup>
            <tbody>
              <tr>
                <td colSpan={4} className="a4-online-head">
                  MEDICAL EXAMINATION
                </td>
                <td>&nbsp;</td>
                <td colSpan={2} className="a4-online-head">
                  LABORATORY INVESTIGATION
                </td>
              </tr>
              <tr>
                <td colSpan={2} className="a4-online-head">
                  TYPE OF EXAMINATION
                </td>
                <td colSpan={2} className="a4-online-head">
                  RESULTS
                </td>
                <td>&nbsp;</td>
                <td className="a4-online-head">TYPE OF LAB INVESTIGATION</td>
                <td className="a4-online-head">RESULT</td>
              </tr>
              <tr>
                <td colSpan={2} rowSpan={2} className="a4-online-head">
                  EYE Visual Acuity
                </td>
                <td className="a4-online-cell" style={{ textAlign: "center" }}>
                  RT
                </td>
                <td className="a4-online-cell" style={{ textAlign: "center" }}>
                  6/6
                </td>
                <td>&nbsp;</td>
                <td className="a4-online-cell">SUGAR</td>
                <td className="a4-online-cell">{report.vitals_and_lab.sugar}</td>
              </tr>
              <tr>
                <td className="a4-online-cell" style={{ textAlign: "center" }}>
                  LT
                </td>
                <td className="a4-online-cell" style={{ textAlign: "center" }}>
                  6/6
                </td>
                <td>&nbsp;</td>
                <td className="a4-online-cell">ALBUMIN</td>
                <td className="a4-online-cell">{report.vitals_and_lab.albumin}</td>
              </tr>
              <tr>
                <td colSpan={2} rowSpan={2} className="a4-online-head">
                  EAR
                </td>
                <td className="a4-online-cell" style={{ textAlign: "center" }}>
                  RT
                </td>
                <td className="a4-online-cell" style={{ textAlign: "center" }}>
                  NAD
                </td>
                <td>&nbsp;</td>
                <td colSpan={2} className="a4-online-head">
                  BLOOD-CBC &amp; GROUPING
                </td>
              </tr>
              <tr>
                <td className="a4-online-cell" style={{ textAlign: "center" }}>
                  LT
                </td>
                <td className="a4-online-cell" style={{ textAlign: "center" }}>
                  NAD
                </td>
                <td>&nbsp;</td>
                <td className="a4-online-cell">MALARIA</td>
                <td className="a4-online-cell">{report.vitals_and_lab.malaria}</td>
              </tr>
              <tr>
                <td colSpan={4} className="a4-online-head">
                  SYSTEMIC EXAM : CARDIO - VASCULAR
                </td>
                <td>&nbsp;</td>
                <td className="a4-online-cell">MICROFILARIA</td>
                <td className="a4-online-cell">{report.vitals_and_lab.microfilaria}</td>
              </tr>
              <tr>
                <td colSpan={2} className="a4-online-cell">
                  B.P
                </td>
                <td colSpan={2} className="a4-online-cell">
                  {report.vitals_and_lab.bp ? `${report.vitals_and_lab.bp} mm of Hg` : ""}
                </td>
                <td>&nbsp;</td>
                <td className="a4-online-cell">BLOOD GROUP</td>
                <td className="a4-online-cell">{report.vitals_and_lab.blood_group}</td>
              </tr>
              <tr>
                <td colSpan={2} className="a4-online-cell">
                  HEART
                </td>
                <td colSpan={2} className="a4-online-cell">
                  NAD
                </td>
                <td>&nbsp;</td>
                <td className="a4-online-cell">HEMOGLOBIN</td>
                <td className="a4-online-cell">
                  {report.vitals_and_lab.haemoglobin
                    ? `${report.vitals_and_lab.haemoglobin}  gm/dl`
                    : ""}
                </td>
              </tr>
              <tr>
                <td colSpan={4} className="a4-online-head">
                  RESPIRATORY EXAM
                </td>
                <td>&nbsp;</td>
                <td className="a4-online-cell">R.B.S / F.B.S</td>
                <td className="a4-online-cell">
                  {report.vitals_and_lab.rbs ? `${report.vitals_and_lab.rbs}  mmol/L` : ""}
                </td>
              </tr>
              <tr>
                <td colSpan={2} className="a4-online-cell">
                  LUNGS
                </td>
                <td colSpan={2} className="a4-online-cell">
                  NAD
                </td>
                <td>&nbsp;</td>
                <td className="a4-online-cell">S. BILIRUBIN</td>
                <td className="a4-online-cell">
                  {report.vitals_and_lab.s_bilirubin
                    ? `${report.vitals_and_lab.s_bilirubin}  mg/dl`
                    : ""}
                </td>
              </tr>
              <tr>
                <td colSpan={2} className="a4-online-cell">
                  GASTROINTESTINAL ABDOMEN
                </td>
                <td colSpan={2} className="a4-online-cell">
                  NAD
                </td>
                <td>&nbsp;</td>
                <td className="a4-online-cell">SGPT</td>
                <td className="a4-online-cell">
                  {report.vitals_and_lab.sgpt ? `${report.vitals_and_lab.sgpt}  U/L` : ""}
                </td>
              </tr>
              <tr>
                <td colSpan={4} className="a4-online-head">
                  OTHERS
                </td>
                <td>&nbsp;</td>
                <td className="a4-online-cell">SGOT</td>
                <td className="a4-online-cell">
                  {report.vitals_and_lab.sgot ? `${report.vitals_and_lab.sgot}  U/L` : ""}
                </td>
              </tr>
              <tr>
                <td colSpan={2} className="a4-online-cell">
                  HERNIA
                </td>
                <td colSpan={2} className="a4-online-cell">
                  ABSENT
                </td>
                <td>&nbsp;</td>
                <td className="a4-online-cell">CREATININE</td>
                <td className="a4-online-cell">
                  {report.vitals_and_lab.creatinine
                    ? `${report.vitals_and_lab.creatinine}  mg/dl`
                    : ""}
                </td>
              </tr>
              <tr>
                <td colSpan={2} className="a4-online-cell">
                  VARICOSE VEINS
                </td>
                <td colSpan={2} className="a4-online-cell">
                  ABSENT
                </td>
                <td>&nbsp;</td>
                <td colSpan={2} className="a4-online-head">
                  BLOOD-ELISA &amp; SEROLOGY
                </td>
              </tr>
              <tr>
                <td colSpan={2} className="a4-online-cell">
                  DEFORMITIES
                </td>
                <td colSpan={2} className="a4-online-cell">
                  ABSENT
                </td>
                <td>&nbsp;</td>
                <td className="a4-online-cell">HIV I &amp; HIV II</td>
                <td className="a4-online-cell">{report.vitals_and_lab.hiv}</td>
              </tr>
              <tr>
                <td colSpan={2} className="a4-online-cell">
                  SKIN
                </td>
                <td colSpan={2} className="a4-online-cell">
                  NAD
                </td>
                <td>&nbsp;</td>
                <td className="a4-online-cell">HBsAg</td>
                <td className="a4-online-cell">{report.vitals_and_lab.hbsag}</td>
              </tr>
              <tr>
                <td colSpan={2} className="a4-online-cell">
                  C.N.S
                </td>
                <td colSpan={2} className="a4-online-cell">
                  NAD
                </td>
                <td>&nbsp;</td>
                <td className="a4-online-cell">ANTI HCV</td>
                <td className="a4-online-cell">{report.vitals_and_lab.anti_hcv}</td>
              </tr>
              <tr>
                <td colSpan={2} className="a4-online-cell">
                  EXTREMITIES
                </td>
                <td colSpan={2} className="a4-online-cell">
                  NAD
                </td>
                <td>&nbsp;</td>
                <td className="a4-online-cell">VDRL</td>
                <td className="a4-online-cell">{report.vitals_and_lab.vdrl}</td>
              </tr>
              <tr>
                <td colSpan={2} className="a4-online-cell">
                  PHYSICAL CONDITION
                </td>
                <td colSpan={2} className="a4-online-cell">
                  NAD
                </td>
                <td>&nbsp;</td>
                <td className="a4-online-cell">TPHA</td>
                <td className="a4-online-cell">{report.vitals_and_lab.tpha}</td>
              </tr>
              <tr>
                <td colSpan={4} className="a4-online-head">
                  X-RAY CONDITION
                </td>
                <td>&nbsp;</td>
                <td className="a4-online-cell">PREGNANCY TEST</td>
                <td className="a4-online-cell">{report.vitals_and_lab.pregnancy}</td>
              </tr>
              <tr>
                <td className="a4-online-cell">CHEST X-RAY</td>
                <td colSpan={3} className="a4-online-cell">
                  {report.vitals_and_lab.chest_xray}
                </td>
                <td>&nbsp;</td>
                <td className="a4-online-cell">OPIATES</td>
                <td className="a4-online-cell">{report.vitals_and_lab.opiates}</td>
              </tr>
              <tr>
                <td colSpan={4} rowSpan={2} className="a4-online-cell" style={{ padding: "3px 5px" }}>
                  Dear Sir/Madam, Mentioned above is the medical report for Mr./Mrs.{" "}
                  <strong>{report.patient.full_name}</strong> Who is{" "}
                  <strong>{report.case.medical_status}</strong> by above mentioned details
                </td>
                <td>&nbsp;</td>
                <td className="a4-online-cell">AMPHETAMINE</td>
                <td className="a4-online-cell">{report.vitals_and_lab.amphetamine}</td>
              </tr>
              <tr>
                <td>&nbsp;</td>
                <td className="a4-online-cell">CANNABINOIDS</td>
                <td className="a4-online-cell">{report.vitals_and_lab.cannabinoids}</td>
              </tr>

              {withSign ? (
                <tr>
                  <td colSpan={4} className="a4-online-cell" style={{ height: "21px" }}>
                    Remarks : {report.case.remarks}
                  </td>
                  <td>&nbsp;</td>
                  <td className="a4-online-cell">LEPROSY</td>
                  <td className="a4-online-cell">{report.vitals_and_lab.leprosy}</td>
                </tr>
              ) : (
                <>
                  <tr>
                    <td
                      colSpan={4}
                      className="a4-online-cell"
                      style={{ height: "22px", verticalAlign: "top", paddingTop: "3px" }}
                    >
                      Remarks : {report.case.remarks}
                    </td>
                    <td>&nbsp;</td>
                    <td
                      rowSpan={3}
                      style={{
                        border: "0px",
                        verticalAlign: "top",
                        paddingTop: "4px",
                        textAlign: "left",
                      }}
                    >
                      {media.xrayUrl && (
                        <img
                          src={media.xrayUrl}
                          alt="Chest X-Ray"
                          width={108}
                          height={98}
                          style={{
                            width: "108px",
                            height: "98px",
                            objectFit: "contain",
                            display: "block",
                          }}
                        />
                      )}
                    </td>
                    <td
                      rowSpan={3}
                      style={{
                        border: "0px",
                        verticalAlign: "bottom",
                        paddingBottom: "6px",
                        textAlign: "left",
                        fontSize: "9.5px",
                      }}
                    >
                      <div style={{ whiteSpace: "nowrap" }}>..................................</div>
                      <div style={{ fontWeight: 700, marginTop: "2px" }}>
                        Doctor&apos;s Signature
                      </div>
                    </td>
                  </tr>
                  <tr>
                    <td colSpan={4} style={{ height: "38px", border: "0px" }}>
                      &nbsp;
                    </td>
                    <td style={{ border: "0px" }}>&nbsp;</td>
                  </tr>
                  <tr>
                    <td colSpan={4} style={{ height: "38px", border: "0px" }}>
                      &nbsp;
                    </td>
                    <td style={{ border: "0px" }}>&nbsp;</td>
                  </tr>
                </>
              )}
            </tbody>
          </table>

          {/* Signature & Official Seal footer strictly for EM* ONLINE_SIGN reports */}
          {withSign && (
            <table
              style={{
                width: "100%",
                tableLayout: "fixed",
                borderCollapse: "collapse",
                marginTop: "6px",
              }}
            >
              <colgroup>
                <col style={{ width: "49%" }} />
                <col style={{ width: "2%" }} />
                <col style={{ width: "49%" }} />
              </colgroup>
              <tbody>
                <tr>
                  <td style={{ textAlign: "center", verticalAlign: "top", paddingTop: "14px" }}>
                    {media.officeSealUrl && (
                      <img
                        src={media.officeSealUrl}
                        alt="Office Seal"
                        style={{
                          width: "112px",
                          height: "auto",
                          display: "block",
                          margin: "0 auto",
                        }}
                      />
                    )}
                  </td>
                  <td>&nbsp;</td>
                  <td style={{ verticalAlign: "top", paddingTop: "3px" }}>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "flex-start",
                        gap: "8px",
                        width: "100%",
                      }}
                    >
                      <div style={{ width: "108px", flexShrink: 0 }}>
                        {media.xrayUrl && (
                          <img
                            src={media.xrayUrl}
                            alt="Chest X-Ray"
                            width={108}
                            height={98}
                            style={{
                              width: "108px",
                              height: "98px",
                              objectFit: "contain",
                              display: "block",
                            }}
                          />
                        )}
                      </div>
                      <div
                        style={{
                          flex: "1 1 auto",
                          display: "flex",
                          justifyContent: "flex-end",
                        }}
                      >
                        {media.doctorSignUrl && (
                          <img
                            src={media.doctorSignUrl}
                            alt="Doctor Signature"
                            style={{
                              width: "172px",
                              height: "auto",
                              display: "block",
                            }}
                          />
                        )}
                      </div>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
