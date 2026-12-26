import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, "../dist");
const siteUrl = (process.env.VITE_SITE_URL || "https://aldohamedical.com").replace(/\/+$/, "");

const CLINIC_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "MedicalClinic",
  name: "AL Doha Medical Center",
  description:
    "Government-approved and BOESL (Jordan) approved overseas health check-up and diagnostic medical center in Banani, Dhaka, Bangladesh.",
  url: siteUrl,
  telephone: "+8801646560492",
  hasMap: "https://maps.app.goo.gl/5TfycL7ZKh5CwuobA",
  address: {
    "@type": "PostalAddress",
    streetAddress: "House-82, Dengue Miah Mension, South (1st Floor), Sainik Club, Banani",
    addressLocality: "Dhaka",
    postalCode: "1213",
    addressCountry: "BD",
  },
  openingHoursSpecification: [
    {
      "@type": "OpeningHoursSpecification",
      dayOfWeek: ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"],
      opens: "09:00",
      closes: "18:00",
    },
  ],
};

const ROUTES = [
  {
    route: "/",
    title:
      "AL Doha Medical Center | Govt. & BOESL Approved Overseas Medical Check-Up Center in Banani, Dhaka",
    description:
      "Check your overseas medical report online by Passport Number and Medical ID. AL Doha Medical Center in Banani, Dhaka is Government & BOESL (Jordan) approved for worldwide foreign employment medical check-ups.",
    priority: "1.0",
  },
  {
    route: "/about",
    title: "About Us | AL Doha Medical Center — Banani, Dhaka",
    description:
      "Learn about AL Doha Medical Center in Banani, Dhaka — a Government-approved and BOESL (Jordan) approved foreign health check-up center serving overseas applicants worldwide.",
    priority: "0.8",
  },
  {
    route: "/services",
    title: "Medical Check-Up Services | AL Doha Medical Center Dhaka",
    description:
      "Complete overseas employment medical screening in Banani, Dhaka: physical examination, digital chest X-ray, blood biochemistry, infectious serology, BOESL Jordan & worldwide visa medicals.",
    priority: "0.9",
  },
  {
    route: "/fitness-criteria",
    title: "Medical Fitness Criteria | AL Doha Medical Center Bangladesh",
    description:
      "Understand official overseas medical fitness criteria, infectious and chronic health screening standards, and Fit, Unfit, or Held Up medical statuses.",
    priority: "0.8",
  },
  {
    route: "/medical-procedure",
    title: "Overseas Medical Check-Up Procedure & Documents | AL Doha Medical Center",
    description:
      "Step-by-step foreign medical check-up procedure in Dhaka: required documents, biometric registration, laboratory tests, chest X-ray, doctor exam, and online report check.",
    priority: "0.8",
  },
  {
    route: "/gallery",
    title: "Clinic Gallery | AL Doha Medical Center Banani, Dhaka",
    description:
      "View photos of AL Doha Medical Center in Banani, Dhaka including reception, automated laboratory, digital X-ray suite, and patient lounge.",
    priority: "0.7",
  },
  {
    route: "/contact",
    title: "Contact & Location Map | AL Doha Medical Center Banani, Dhaka",
    description:
      "Visit AL Doha Medical Center at House-82, Sainik Club, Banani, Dhaka-1213. Call or WhatsApp 01646560492 (Sat–Thu, 9:00 AM – 6:00 PM).",
    priority: "0.9",
  },
  {
    route: "/blog",
    title: "Overseas Medical Guides & Bangladesh Visa Health Blog | AL Doha Medical Center",
    description:
      "Helpful Bangladesh guides on overseas medical report check online, BOESL Jordan medical check-up in Dhaka, foreign job medical test list, and fitness preparation.",
    priority: "0.9",
  },
  {
    route: "/blog/check-overseas-medical-report-online-bangladesh",
    title: "How to Check Overseas Medical Report Online in Bangladesh | AL Doha Medical Center",
    description:
      "Step-by-step guide to checking your foreign employment medical report online in Bangladesh using your Passport Number and Medical ID.",
    priority: "0.8",
  },
  {
    route: "/blog/boesl-jordan-medical-checkup-dhaka-guide",
    title: "BOESL Jordan Medical Check-Up in Dhaka: Requirements & Procedure | AL Doha Medical Center",
    description:
      "Complete guide for BOESL Jordan applicants in Bangladesh: approved Banani medical center, required documents, lab tests, and report verification.",
    priority: "0.8",
  },
  {
    route: "/blog/foreign-employment-medical-tests-banani-dhaka",
    title: "Foreign Employment Medical Test List in Banani, Dhaka | AL Doha Medical Center",
    description:
      "Full list of blood, urine, serology, physical, and digital chest X-ray examinations conducted during foreign visa medical check-ups in Dhaka.",
    priority: "0.8",
  },
  {
    route: "/blog/causes-of-medical-unfit-or-held-up-bangladesh",
    title: "Why Foreign Medical Reports Become Unfit or Held Up | AL Doha Medical Center",
    description:
      "Common medical reasons behind Unfit or Held Up results in overseas health screenings and what applicants in Bangladesh should know.",
    priority: "0.8",
  },
  {
    route: "/blog/prepare-for-overseas-medical-checkup-bangladesh",
    title: "How to Prepare Before Your Overseas Medical Check-Up in Bangladesh | AL Doha Medical Center",
    description:
      "Essential checklist before visiting AL Doha Medical Center in Banani, Dhaka: fasting, sleep, hydration, and original passport requirements.",
    priority: "0.8",
  },
  {
    route: "/blog/govt-approved-medical-center-dhaka-worldwide-visa",
    title: "Government-Approved Medical Center in Dhaka for Worldwide Visas | AL Doha Medical Center",
    description:
      "How AL Doha Medical Center supports overseas job seekers and travelers across Asia, Europe, and the Middle East with fast verified health reports.",
    priority: "0.8",
  },
];

function escapeAttr(str) {
  return str.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

const baseHtml = fs.readFileSync(path.join(distDir, "index.html"), "utf8");
const todayIso = new Date().toISOString().slice(0, 10);

for (const r of ROUTES) {
  const canonical = `${siteUrl}${r.route === "/" ? "/" : r.route}`;
  const headExtra = [
    `<link rel="canonical" href="${escapeAttr(canonical)}" />`,
    `<meta property="og:url" content="${escapeAttr(canonical)}" />`,
    `<script type="application/ld+json">${JSON.stringify(CLINIC_JSON_LD)}</script>`,
  ].join("\n    ");

  let html = baseHtml
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeAttr(r.title)}</title>`)
    .replace(
      /<meta\s+name="description"\s+content="[^"]*"\s*\/>/,
      `<meta name="description" content="${escapeAttr(r.description)}" />`
    )
    .replace(
      /<meta\s+property="og:title"\s+content="[^"]*"\s*\/>/,
      `<meta property="og:title" content="${escapeAttr(r.title)}" />`
    )
    .replace(
      /<meta\s+property="og:description"\s+content="[^"]*"\s*\/>/,
      `<meta property="og:description" content="${escapeAttr(r.description)}" />`
    )
    .replace("<!--SEO_HEAD_EXTRA-->", headExtra);

  if (r.route === "/") {
    fs.writeFileSync(path.join(distDir, "index.html"), html, "utf8");
  } else {
    const outDir = path.join(distDir, r.route.replace(/^\/+/, ""));
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, "index.html"), html, "utf8");
  }
}

const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${ROUTES.map(
  (r) => `  <url>
    <loc>${siteUrl}${r.route === "/" ? "/" : r.route}</loc>
    <lastmod>${todayIso}</lastmod>
    <changefreq>${r.route.startsWith("/blog") ? "monthly" : "weekly"}</changefreq>
    <priority>${r.priority}</priority>
  </url>`
).join("\n")}
</urlset>
`;

const robotsTxt = `User-agent: *
Allow: /
Disallow: /verify/

Sitemap: ${siteUrl}/sitemap.xml
`;

fs.writeFileSync(path.join(distDir, "sitemap.xml"), sitemapXml, "utf8");
fs.writeFileSync(path.join(distDir, "robots.txt"), robotsTxt, "utf8");
console.log(`Pre-rendered ${ROUTES.length} SEO routes + sitemap.xml + robots.txt`);
