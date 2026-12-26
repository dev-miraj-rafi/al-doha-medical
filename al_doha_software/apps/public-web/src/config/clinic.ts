export const SITE_URL = (
  import.meta.env.VITE_SITE_URL || "https://aldohamedical.com"
).replace(/\/+$/, "");

export const CLINIC = {
  name: "AL Doha Medical Center",
  banglaName: "আল-দোহা মেডিকেল সেন্টার",
  shortName: "AL DOHA",
  logoUrl: "/logo-aldoha.png",
  bdGovtSealUrl: "/bd-govt-seal.svg",
  address:
    "House-82, Dengue Miah Mension, South (1st Floor), Sainik Club, Banani, Dhaka-1213, Bangladesh",
  shortAddress: "House-82, Sainik Club, Banani, Dhaka-1213",
  phoneRaw: "01646560492",
  phoneDisplay: "+880 1646-560492",
  phoneTel: "+8801646560492",
  whatsappUrl: "https://wa.me/8801646560492",
  hours: "Saturday – Thursday, 9:00 AM – 6:00 PM",
  closedDay: "Friday Closed",
  googleMapsShortUrl: "https://maps.app.goo.gl/5TfycL7ZKh5CwuobA",
  googleMapsEmbedUrl:
    "https://www.google.com/maps?q=AL+Doha+Medical+Center+Sainik+Club+Banani+Dhaka-1213&output=embed",
};

export const PUBLIC_NAV = [
  { to: "/", label: "Home", end: true },
  { to: "/about", label: "About Us", end: false },
  { to: "/services", label: "Services", end: false },
  { to: "/fitness-criteria", label: "Fitness Criteria", end: false },
  { to: "/medical-procedure", label: "Medical Procedure", end: false },
  { to: "/gallery", label: "Gallery", end: false },
  { to: "/contact", label: "Contact", end: false },
  { to: "/blog", label: "Blog", end: false },
] as const;

export function buildClinicJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "MedicalClinic",
    name: CLINIC.name,
    alternateName: CLINIC.banglaName,
    description:
      "Government-approved overseas medical check-up center in Banani, Dhaka serving job seekers and international travelers from all over Bangladesh.",
    url: SITE_URL,
    logo: `${SITE_URL}${CLINIC.logoUrl}`,
    telephone: CLINIC.phoneTel,
    hasMap: CLINIC.googleMapsShortUrl,
    medicalSpecialty: ["Diagnostic", "PublicHealth"],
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
    areaServed: {
      "@type": "Country",
      name: "Bangladesh",
    },
  };
}
