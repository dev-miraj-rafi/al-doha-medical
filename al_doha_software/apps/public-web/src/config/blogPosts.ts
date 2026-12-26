export interface BlogFaq {
  q: string;
  a: string;
}

export interface BlogSection {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
}

export interface BlogPost {
  slug: string;
  title: string;
  metaTitle: string;
  description: string;
  keywords: string;
  category: "Report Check" | "BOESL Jordan" | "Medical Guide" | "Preparation";
  readTime: string;
  publishedDate: string;
  image: string;
  excerpt: string;
  sections: BlogSection[];
  faqs: BlogFaq[];
}

export const BLOG_POSTS: BlogPost[] = [
  {
    slug: "check-overseas-medical-report-online-bangladesh",
    title: "How to Check Your Overseas Medical Report Online in Bangladesh",
    metaTitle: "How to Check Overseas Medical Report Online in Bangladesh | AL Doha Medical Center",
    description:
      "Step-by-step guide to checking your foreign employment medical report online in Bangladesh using your Passport Number and Medical ID.",
    keywords:
      "check overseas medical report online Bangladesh, medical report check by passport number Dhaka, AL Doha medical report check, fit unfit medical status online",
    category: "Report Check",
    readTime: "4 min read",
    publishedDate: "2026-01-10",
    image: "/gallery/reception.jpg",
    excerpt:
      "Need to confirm whether your medical status is FIT, HELD UP, or UNFIT? Here is how to check your official digital medical report in seconds using your Passport Number and Medical ID.",
    sections: [
      {
        heading: "Why Online Medical Report Verification Matters",
        paragraphs: [
          "After completing an overseas employment or travel medical examination in Dhaka, applicants and recruiting coordinators want quick confirmation without making extra trips across city traffic.",
          "AL Doha Medical Center provides 24/7 direct online report verification right on our homepage so you can see both your 1-line fitness decision and your complete official digital medical report anytime.",
        ],
      },
      {
        heading: "Step-by-Step: Check Your Report by Passport Number & Medical ID",
        paragraphs: [
          "Keep your original passport and the Medical ID (REG. NO) printed on your registration slip ready, then follow these simple steps:",
        ],
        bullets: [
          "Visit the AL Doha Medical Center homepage and locate the Online Medical Report Check box at the top.",
          "Type your exact Passport Number without extra spaces.",
          "Enter your Medical ID (for example: EM-26-1230 or BR-26-506).",
          "Click 'Check Report' to instantly view your 1-line fitness banner (FIT / UNFIT / HELD UP / PENDING) and full medical report below.",
          "You can also scan the QR code printed on your physical medical report with any smartphone camera to verify authenticity directly.",
        ],
      },
      {
        heading: "What If Your Report Says 'Pending'?",
        paragraphs: [
          "If your report shows PENDING, it simply means laboratory testing or physician verification is still in progress. Check again after a few hours or contact our Banani desk at 01646560492 during visiting hours (Saturday – Thursday, 9:00 AM – 6:00 PM).",
        ],
      },
    ],
    faqs: [
      {
        q: "Can I check my medical report using only my passport number?",
        a: "To protect patient privacy, AL Doha Medical Center requires both your Passport Number and your Medical ID (REG. NO) together before displaying your medical report.",
      },
      {
        q: "Is the online medical report printable?",
        a: "Yes. Once your report loads on screen, click the 'Print Report' button above the report sheet to print a clean A4 copy.",
      },
    ],
  },
  {
    slug: "boesl-jordan-medical-checkup-dhaka-guide",
    title: "BOESL Jordan Medical Check-Up in Dhaka: Requirements & Procedure",
    metaTitle:
      "BOESL Jordan Medical Check-Up in Dhaka: Requirements & Procedure | AL Doha Medical Center",
    description:
      "Complete guide for BOESL Jordan applicants in Bangladesh: approved Banani medical center, required documents, lab tests, and report verification.",
    keywords:
      "BOESL Jordan medical checkup Dhaka, BOESL approved medical center Banani, Jordan visa medical test Bangladesh, AL Doha Medical Center Jordan",
    category: "BOESL Jordan",
    readTime: "5 min read",
    publishedDate: "2026-01-14",
    image: "/gallery/laboratory.jpg",
    excerpt:
      "Selected through BOESL for employment in Jordan? Learn what documents to bring, which clinical tests are included, and how to complete your medical check-up smoothly in Banani, Dhaka.",
    sections: [
      {
        heading: "BOESL Approved Medical Center in Banani, Dhaka",
        paragraphs: [
          "Bangladesh Overseas Employment and Services Limited (BOESL) sends thousands of skilled workers and garments/industrial professionals to Jordan every year through transparent government channels.",
          "AL Doha Medical Center at House-82, Sainik Club, Banani, Dhaka-1213 is officially Government-approved and BOESL-approved for Jordan medical examinations, helping applicants complete all required screenings cleanly under one roof.",
        ],
      },
      {
        heading: "Documents Required for BOESL Jordan Medical",
        paragraphs: [
          "Bring the following original items when visiting our reception desk between 9:00 AM and 6:00 PM (Saturday to Thursday):",
        ],
        bullets: [
          "Original valid Bangladesh Passport.",
          "BOESL selection / medical referral slip (printed copy).",
          "National ID card photocopy (if requested on your BOESL slip).",
          "Corrective eyeglasses if you wear them for distant or near vision.",
        ],
      },
      {
        heading: "Medical Tests Included in the Screening",
        paragraphs: [
          "During your visit, our clinical team performs biometric registration, physical & optical evaluation, blood biochemistry (Hb%, blood group, sugar, liver & kidney markers), infectious serology (HIV, HBsAg, Anti-HCV, VDRL/TPHA), routine urine analysis, and digital chest X-ray (P/A view).",
        ],
      },
    ],
    faqs: [
      {
        q: "Where is AL Doha Medical Center located for BOESL Jordan check-ups?",
        a: "We are located at House-82, Dengue Miah Mension, South (1st Floor), Sainik Club, Banani, Dhaka-1213 — very close to Kakoli & Sainik Club.",
      },
      {
        q: "How do I check my BOESL Jordan medical result?",
        a: "Enter your Passport Number and Medical ID in the Online Medical Report Check form on our homepage to check your FIT/UNFIT status anytime.",
      },
    ],
  },
  {
    slug: "foreign-employment-medical-tests-banani-dhaka",
    title: "Complete Foreign Employment Medical Test List in Banani, Dhaka",
    metaTitle: "Foreign Employment Medical Test List in Banani, Dhaka | AL Doha Medical Center",
    description:
      "Full list of blood, urine, serology, physical, and digital chest X-ray examinations conducted during foreign visa medical check-ups in Dhaka.",
    keywords:
      "foreign employment medical test list Bangladesh, overseas visa medical checkup tests Dhaka, blood test chest x-ray Banani medical center",
    category: "Medical Guide",
    readTime: "5 min read",
    publishedDate: "2026-01-18",
    image: "/gallery/xray-room.jpg",
    excerpt:
      "Wondering exactly what doctors test during an overseas visa medical check-up in Dhaka? Here is the complete breakdown of physical, lab, and radiology examinations.",
    sections: [
      {
        heading: "1. Physical & Optical Examination",
        paragraphs: [
          "Every overseas applicant begins with a structured clinical check-up performed by a registered physician:",
        ],
        bullets: [
          "Height, weight, pulse, and blood pressure measurements.",
          "Cardiovascular (heart) and respiratory (lung) auscultation.",
          "Ear, Nose, Throat (ENT), abdominal, hernia, and musculoskeletal assessment.",
          "Distant and near vision testing for both eyes.",
        ],
      },
      {
        heading: "2. Pathology, Biochemistry & Serology Laboratory",
        paragraphs: [
          "Automated analyzers test blood and urine samples to screen both general organ function and communicable infections:",
        ],
        bullets: [
          "Hematology: Haemoglobin (Hb%), Blood Grouping & Rh Factor, Malaria & Microfilaria.",
          "Biochemistry: Blood Sugar (RBS/FBS), S. Bilirubin, SGPT, SGOT, and Serum Creatinine.",
          "Infectious Serology: HIV I & II, HBsAg (Hepatitis B), Anti-HCV (Hepatitis C), VDRL & TPHA.",
          "Urine Analysis: Urine Sugar, Albumin, and pregnancy test where required.",
        ],
      },
      {
        heading: "3. Digital Chest X-Ray (P/A View)",
        paragraphs: [
          "A high-resolution posteroanterior (P/A) chest radiograph evaluates lung fields, cardiac silhouette, and thoracic structures to ensure applicants are free of active pulmonary tuberculosis or severe cardiopulmonary pathology.",
        ],
      },
    ],
    faqs: [
      {
        q: "Are all blood tests and X-rays done inside AL Doha Medical Center?",
        a: "Yes. Reception, biometric capture, phlebotomy, automated pathology lab, digital chest X-ray, and physician exam are all completed in-house at our Banani facility.",
      },
    ],
  },
  {
    slug: "causes-of-medical-unfit-or-held-up-bangladesh",
    title: "Why Overseas Medical Reports Become Unfit or Held Up in Bangladesh",
    metaTitle: "Why Foreign Medical Reports Become Unfit or Held Up | AL Doha Medical Center",
    description:
      "Common medical reasons behind Unfit or Held Up results in overseas health screenings and what applicants in Bangladesh should know.",
    keywords:
      "medical unfit reasons Bangladesh, held up medical report meaning Dhaka, overseas visa medical fitness criteria Bangladesh",
    category: "Medical Guide",
    readTime: "4 min read",
    publishedDate: "2026-01-22",
    image: "/gallery/laboratory.jpg",
    excerpt:
      "Understand the difference between HELD UP and UNFIT medical results, the most common clinical causes, and how proper health preparation helps avoid preventable delays.",
    sections: [
      {
        heading: "Difference Between 'Held Up' and 'Unfit'",
        paragraphs: [
          "A HELD UP status does not automatically mean permanent disqualification. It indicates that a parameter—such as temporarily high blood pressure, elevated blood sugar, or a shadow needing a repeat chest view—needs medical review or follow-up.",
          "An UNFIT status is issued when confirmed laboratory or radiological tests identify a condition that does not meet the destination country's mandatory health standards.",
        ],
      },
      {
        heading: "Most Common Reasons for Held Up or Unfit Decisions",
        paragraphs: [
          "Across international employment health check-ups in Bangladesh, the most frequent findings include:",
        ],
        bullets: [
          "Reactive infectious screening (Hepatitis B, Hepatitis C, HIV, or untreated VDRL/TPHA).",
          "Active pulmonary TB or major lung scarring visible on digital chest X-ray.",
          "Uncontrolled high blood pressure or severely elevated blood sugar.",
          "Markedly raised liver enzymes (SGPT/SGOT) or kidney Serum Creatinine.",
          "Uncorrected severe vision deficits when glasses were not brought to the exam.",
        ],
      },
      {
        heading: "Smart Steps Applicants Can Take",
        paragraphs: [
          "If you wear prescription glasses, always bring them on your exam day. Get adequate sleep the night before, stay hydrated, and avoid heavy oily food or excessive caffeine prior to testing so temporary stress does not skew blood pressure or metabolic readings.",
        ],
      },
    ],
    faqs: [
      {
        q: "Can a Held Up status turn into FIT after follow-up?",
        a: "Yes, in many temporary cases (like borderline blood pressure or repeat lab confirmation), once re-evaluated and cleared by our physician, the status can be finalized.",
      },
    ],
  },
  {
    slug: "prepare-for-overseas-medical-checkup-bangladesh",
    title: "How to Prepare Before Your Overseas Medical Check-Up in Bangladesh",
    metaTitle:
      "How to Prepare Before Your Overseas Medical Check-Up in Bangladesh | AL Doha Medical Center",
    description:
      "Essential checklist before visiting AL Doha Medical Center in Banani, Dhaka: sleep, hydration, diet, documents, and original passport requirements.",
    keywords:
      "how to prepare for overseas medical checkup Bangladesh, foreign medical test tips Dhaka, fasting before visa medical checkup Bangladesh",
    category: "Preparation",
    readTime: "4 min read",
    publishedDate: "2026-01-26",
    image: "/gallery/reception.jpg",
    excerpt:
      "Simple day-before habits—from proper hydration and sleep to bringing the right passport documents—help ensure accurate readings and a fast, stress-free check-up.",
    sections: [
      {
        heading: "The Night Before Your Examination",
        paragraphs: [
          "Small lifestyle choices during the 24 hours before your visit can make a noticeable difference in blood pressure, pulse rate, and routine chemistry values:",
        ],
        bullets: [
          "Sleep at least 7–8 hours so fatigue does not elevate blood pressure.",
          "Eat a balanced, light dinner and avoid very oily, salty, or sugary foods.",
          "Drink plenty of clean drinking water to stay comfortably hydrated for blood and urine tests.",
          "Avoid tobacco, energy drinks, and unnecessary over-the-counter painkillers unless prescribed.",
        ],
      },
      {
        heading: "What to Pack on Exam Morning",
        paragraphs: [
          "Double-check your folder before leaving for Banani, Dhaka:",
        ],
        bullets: [
          "Original valid Passport (photocopies alone cannot replace the original).",
          "Any BOESL slip or employer medical referral document.",
          "Prescription glasses or contact lenses if you use them.",
          "Comfortable clothing without heavy metallic buttons on the chest for a quick X-ray.",
        ],
      },
      {
        heading: "Best Time to Visit Our Banani Center",
        paragraphs: [
          "AL Doha Medical Center is open Saturday to Thursday from 9:00 AM to 6:00 PM (Friday Closed). Arriving in the morning allows smooth registration, lab work, X-ray, and physician evaluation with minimal waiting.",
        ],
      },
    ],
    faqs: [
      {
        q: "Do I need an advance appointment to visit AL Doha Medical Center?",
        a: "Walk-in registration is available Saturday through Thursday from 9:00 AM to 6:00 PM. You can also call or WhatsApp 01646560492 before visiting.",
      },
    ],
  },
  {
    slug: "govt-approved-medical-center-dhaka-worldwide-visa",
    title: "Government-Approved Medical Center in Dhaka for Worldwide Visas",
    metaTitle:
      "Government-Approved Medical Center in Dhaka for Worldwide Visas | AL Doha Medical Center",
    description:
      "How AL Doha Medical Center supports overseas job seekers and travelers across Asia, Europe, and the Middle East with fast verified health reports.",
    keywords:
      "government approved medical center Dhaka, Banani overseas medical center, worldwide visa medical checkup Bangladesh, foreign work medical Dhaka",
    category: "Medical Guide",
    readTime: "4 min read",
    publishedDate: "2026-02-01",
    image: "/gallery/xray-room.jpg",
    excerpt:
      "Looking for a trusted Government-approved medical center in Dhaka for foreign employment or international travel? Discover how AL Doha Medical Center serves worldwide destinations.",
    sections: [
      {
        heading: "Serving International Applicants Across Worldwide Destinations",
        paragraphs: [
          "Every year, skilled Bangladeshi professionals, technical workers, hospitality staff, and international travelers require reliable health clearance for destinations across Asia, Europe, the Middle East, and beyond.",
          "AL Doha Medical Center combines Government-approved diagnostic standards, official BOESL approval for Jordan, modern in-house pathology & digital radiology, and instant online report verification.",
        ],
      },
      {
        heading: "Why Banani, Dhaka Is Ideal for Applicants From All Districts",
        paragraphs: [
          "Located at House-82, Dengue Miah Mension, South (1st Floor), Sainik Club, Banani, Dhaka-1213, our center sits along Dhaka's central Airport Road corridor—making access quick from Hazrat Shahjalal International Airport, Mohakhali, Uttara, and major inter-district bus terminals.",
        ],
      },
      {
        heading: "Transparent Verification for Applicants & Employers",
        paragraphs: [
          "Every issued report includes a unique Medical ID, barcode, and QR code linked directly to our official online verification portal. Employers and applicants anywhere in the world can confirm authenticity within seconds.",
        ],
      },
    ],
    faqs: [
      {
        q: "Which countries does AL Doha Medical Center provide medical check-ups for?",
        a: "We are Government-approved and BOESL-approved for Jordan, and provide comprehensive overseas health check-ups for workers and travelers heading to destinations worldwide.",
      },
    ],
  },
];

export function getBlogPostBySlug(slug: string): BlogPost | undefined {
  return BLOG_POSTS.find((p) => p.slug === slug);
}
