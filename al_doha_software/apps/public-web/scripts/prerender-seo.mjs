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
  alternateName: "আল-দোহা মেডিকেল সেন্টার",
  description:
    "Government-approved overseas medical check-up center in Banani, Dhaka serving job seekers and travelers from all over Bangladesh.",
  url: siteUrl,
  logo: `${siteUrl}/logo-aldoha.png`,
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
    title: "AL Doha Medical Center | Overseas Medical Check-Up Center in Bangladesh",
    description:
      "Check your medical report online by Passport Number or Medical ID. AL Doha Medical Center in Banani, Dhaka is a Government-approved medical center serving all over Bangladesh.",
    priority: "1.0",
  },
  {
    route: "/about",
    title: "About Us | AL Doha Medical Center Bangladesh",
    description:
      "Learn about AL Doha Medical Center, a Government-approved and BOESL (Jordan) approved overseas medical check-up center serving applicants from all over Bangladesh.",
    priority: "0.8",
  },
  {
    route: "/services",
    title: "Medical Services | AL Doha Medical Center Bangladesh",
    description:
      "Complete overseas medical check-up services at AL Doha Medical Center: physical check-up, eye test, digital chest X-ray, blood tests, urine tests, and BOESL Jordan medicals.",
    priority: "0.9",
  },
  {
    route: "/fitness-criteria",
    title: "Fitness Criteria | AL Doha Medical Center Bangladesh",
    description:
      "Simple guide to overseas medical fitness results (FIT, HELD UP, UNFIT, PENDING) and common health conditions checked during foreign medical exams in Bangladesh.",
    priority: "0.8",
  },
  {
    route: "/medical-procedure",
    title: "Medical Procedure | AL Doha Medical Center Bangladesh",
    description:
      "Simple step-by-step overseas medical check-up process at AL Doha Medical Center: required documents, lab tests, chest X-ray, and online report checking.",
    priority: "0.8",
  },
  {
    route: "/gallery",
    title: "Photo Gallery | AL Doha Medical Center",
    description:
      "Photos of AL Doha Medical Center in Banani, Dhaka including reception, pathology laboratory, and digital chest X-ray room.",
    priority: "0.7",
  },
  {
    route: "/contact",
    title: "Contact Us | AL Doha Medical Center Banani, Dhaka",
    description:
      "Visit AL Doha Medical Center at House-82, Sainik Club, Banani, Dhaka-1213. Call 01646560492 (Sat–Thu, 9:00 AM – 6:00 PM).",
    priority: "0.9",
  },
  {
    route: "/blog",
    title: "Medical Guides & Blog | AL Doha Medical Center Bangladesh",
    description:
      "Helpful guides on checking overseas medical reports online in Bangladesh, BOESL Jordan medical check-ups, medical test lists, and exam preparation.",
    priority: "0.9",
  },
  {
    route: "/blog/check-overseas-medical-report-online-bangladesh",
    title: "How to Check Overseas Medical Report Online in Bangladesh | AL Doha Medical Center",
    description:
      "Simple guide to checking your overseas medical report online in Bangladesh using your Passport Number or Medical ID.",
    priority: "0.8",
  },
  {
    route: "/blog/boesl-jordan-medical-checkup-dhaka-guide",
    title: "BOESL Jordan Medical Check-Up Guide | AL Doha Medical Center Bangladesh",
    description:
      "Guide for BOESL Jordan applicants in Bangladesh: what documents to bring, medical tests included, and how to check your report online.",
    priority: "0.8",
  },
  {
    route: "/blog/foreign-employment-medical-tests-banani-dhaka",
    title: "Overseas Job Medical Test List in Bangladesh | AL Doha Medical Center",
    description:
      "Simple list of physical exams, blood tests, urine tests, and chest X-ray done during foreign employment medical check-ups in Bangladesh.",
    priority: "0.8",
  },
  {
    route: "/blog/causes-of-medical-unfit-or-held-up-bangladesh",
    title: "Why Overseas Medical Reports Become Unfit or Held Up | AL Doha Medical Center",
    description:
      "Plain explanation of the difference between Held Up and Unfit results and common health reasons behind them.",
    priority: "0.8",
  },
  {
    route: "/blog/prepare-for-overseas-medical-checkup-bangladesh",
    title: "How to Prepare Before Your Overseas Medical Check-Up | AL Doha Medical Center",
    description:
      "Simple checklist before visiting AL Doha Medical Center: rest, water, food, and what documents to carry.",
    priority: "0.8",
  },
  {
    route: "/blog/govt-approved-medical-center-dhaka-worldwide-visa",
    title: "Overseas Medical Check-Up Center for Bangladesh | AL Doha Medical Center",
    description:
      "How AL Doha Medical Center in Banani, Dhaka serves overseas job seekers and travelers from all 64 districts of Bangladesh.",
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
Disallow: /report/

Sitemap: ${siteUrl}/sitemap.xml
`;

fs.writeFileSync(path.join(distDir, "sitemap.xml"), sitemapXml, "utf8");
fs.writeFileSync(path.join(distDir, "robots.txt"), robotsTxt, "utf8");
console.log(`Pre-rendered ${ROUTES.length} SEO routes + sitemap.xml + robots.txt`);
