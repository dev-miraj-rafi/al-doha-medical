import type { IssuedReportSnapshotV1 } from "@aldoha/shared";
import { LetterheadBanner } from "./LetterheadBanner";

export function SingleTestTemplate({ data }: { data: IssuedReportSnapshotV1 }) {
  const meds = data.single_test.medicines.filter((m) => m.trim().length > 0);

  return (
    <div style={{ fontFamily: "Verdana, Geneva, sans-serif", fontSize: "12px", color: "#000" }}>
      {/* Unified House-82 Letterhead Banner */}
      <div style={{ marginBottom: "38px" }}>
        <LetterheadBanner
          variant="full"
          letterheadKey={data.branding.letterhead_key}
          clinicName={data.branding.clinic_name}
          clinicAddress={data.branding.clinic_address}
        />
      </div>

      {/* Centered Bordered Title Box */}
      <div style={{ textAlign: "center", marginBottom: "28px" }}>
        <span
          style={{
            display: "inline-block",
            border: "1px solid #000",
            fontSize: "17.5px",
            fontWeight: 700,
            padding: "4px 18px",
            lineHeight: 1.25,
          }}
        >
          MEDICAL CHECK-UP REPORT
        </span>
      </div>

      {/* Reg No / Date / Country Box */}
      <table
        style={{
          width: "84%",
          tableLayout: "fixed",
          borderCollapse: "collapse",
          margin: "0 auto",
        }}
      >
        <colgroup>
          <col style={{ width: "21%" }} />
          <col style={{ width: "46%" }} />
          <col style={{ width: "33%" }} />
        </colgroup>
        <tbody>
          <tr>
            <td className="a4-single-cell">Reg No. :</td>
            <td className="a4-single-cell">{data.case.reg_no}</td>
            <td className="a4-single-cell" style={{ whiteSpace: "nowrap" }}>
              Date : {data.case.exam_date || data.case.reg_date}
            </td>
          </tr>
          <tr>
            <td className="a4-single-cell">Country Name :</td>
            <td colSpan={2} className="a4-single-cell">
              {data.case.country}
            </td>
          </tr>
        </tbody>
      </table>

      {/* Examination Certification */}
      <div style={{ width: "84%", margin: "24px auto 12px auto", fontSize: "12px" }}>
        Certified that I have examined
      </div>

      {/* Patient Information Box */}
      <table
        style={{
          width: "84%",
          tableLayout: "fixed",
          borderCollapse: "collapse",
          margin: "0 auto",
        }}
      >
        <colgroup>
          <col style={{ width: "21%" }} />
          <col style={{ width: "50%" }} />
          <col style={{ width: "9%" }} />
          <col style={{ width: "20%" }} />
        </colgroup>
        <tbody>
          <tr>
            <td className="a4-single-cell">Patient Name :</td>
            <td className="a4-single-cell">{data.patient.full_name}</td>
            <td className="a4-single-cell">Age</td>
            <td className="a4-single-cell" style={{ whiteSpace: "nowrap" }}>
              {data.patient.age_years !== null ? `${data.patient.age_years}  Yrs` : ""}
            </td>
          </tr>
          <tr>
            <td className="a4-single-cell">Father&apos;s Name :</td>
            <td className="a4-single-cell">{data.patient.father_name}</td>
            <td className="a4-single-cell">Sex</td>
            <td className="a4-single-cell">{data.patient.gender}</td>
          </tr>
        </tbody>
      </table>

      {/* Passport Certification & Reports Heading */}
      <div
        style={{
          width: "84%",
          margin: "24px auto 0 auto",
          fontSize: "12px",
          lineHeight: 2.0,
        }}
      >
        <div>Certified that the above mentioned person</div>
        <div>
          Having a {data.patient.nationality || "Bangladeshi"} National Passport Holder :&nbsp;&nbsp;
          {data.patient.passport_no}
        </div>
        <div>Find Him / Her Medically,</div>
        <div
          style={{
            textAlign: "center",
            fontSize: "14px",
            fontWeight: 700,
            margin: "8px 0 12px 0",
          }}
        >
          <u>Reports</u>
        </div>
      </div>

      {/* Results Table */}
      <table
        style={{
          width: "72%",
          tableLayout: "fixed",
          borderCollapse: "collapse",
          margin: "0 auto",
        }}
      >
        <colgroup>
          <col style={{ width: "14%" }} />
          <col style={{ width: "49%" }} />
          <col style={{ width: "37%" }} />
        </colgroup>
        <tbody>
          <tr>
            <td className="a4-single-cell" style={{ textAlign: "center", fontWeight: 700 }}>
              SL. NO.
            </td>
            <td className="a4-single-cell" style={{ fontWeight: 700 }}>
              Test Name
            </td>
            <td className="a4-single-cell" style={{ fontWeight: 700 }}>
              Result
            </td>
          </tr>
          <tr>
            <td
              className="a4-single-cell"
              style={{ textAlign: "center", height: "30px" }}
            >
              01
            </td>
            <td className="a4-single-cell" style={{ height: "30px" }}>
              {data.single_test.test_name}
            </td>
            <td className="a4-single-cell" style={{ height: "30px" }}>
              {data.single_test.result}
            </td>
          </tr>
        </tbody>
      </table>

      {/* Comments */}
      <div style={{ width: "72%", margin: "16px auto 0 auto", fontSize: "12px" }}>
        <strong>Comments:</strong>&nbsp;&nbsp;
        <strong>{data.single_test.comments}</strong>
      </div>

      {/* Medicines & Doctor's Signature */}
      <table
        style={{
          width: "84%",
          tableLayout: "fixed",
          borderCollapse: "collapse",
          margin: "20px auto 0 auto",
          fontSize: "12px",
        }}
      >
        <colgroup>
          <col style={{ width: "62%" }} />
          <col style={{ width: "38%" }} />
        </colgroup>
        <tbody>
          <tr>
            <td style={{ verticalAlign: "top", minHeight: "120px" }}>
              <div>
                <u>
                  <strong>Medicines:</strong>
                </u>
              </div>
              {meds.length > 0 && (
                <div style={{ marginTop: "6px", lineHeight: 1.6 }}>
                  {meds.map((m, idx) => (
                    <div key={idx}>{m}</div>
                  ))}
                </div>
              )}
            </td>
            <td
              style={{
                textAlign: "center",
                verticalAlign: "top",
                paddingTop: "52px",
              }}
            >
              <u>
                <strong>Doctor&apos;s Signature</strong>
              </u>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
