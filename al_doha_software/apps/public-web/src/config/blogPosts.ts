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
      "Simple guide to checking your overseas medical report online in Bangladesh using your Passport Number or Medical ID.",
    keywords:
      "check overseas medical report online Bangladesh, medical report check by passport number, AL Doha medical report check",
    category: "Report Check",
    readTime: "3 min read",
    publishedDate: "2026-01-10",
    image: "/gallery/reception.jpg",
    excerpt:
      "Want to check whether your medical report is FIT, HELD UP, or UNFIT from home? Use your Passport Number or Medical ID on our home page.",
    sections: [
      {
        heading: "Check Your Report From Anywhere in Bangladesh",
        paragraphs: [
          "After finishing your medical check-up, you do not have to travel back to Dhaka just to ask whether your report is ready.",
          "AL Doha Medical Center lets you check your report online 24 hours a day from your phone or computer.",
        ],
      },
      {
        heading: "How to Search Online",
        paragraphs: [
          "Keep your Passport Number or Medical ID (printed on your slip) ready and follow these steps:",
        ],
        bullets: [
          "Go to the AL Doha Medical Center home page.",
          "Type either your Passport Number or your Medical ID in the search box.",
          "Click 'Check Report'.",
          "Your result (FIT, UNFIT, HELD UP, or PENDING) and full medical report will appear on screen.",
          "You can also scan the QR code on your printed report using your phone camera.",
        ],
      },
      {
        heading: "What If Your Status Shows Pending?",
        paragraphs: [
          "Pending means your lab or doctor check is still being finished. Please check again after a few hours or call 01646560492 (Saturday – Thursday, 9:00 AM – 6:00 PM).",
        ],
      },
    ],
    faqs: [
      {
        q: "Can I search using only my Passport Number or only my Medical ID?",
        a: "Yes. Our search box accepts either your Passport Number or your Medical ID.",
      },
      {
        q: "Can I print my online medical report?",
        a: "Yes. Once your report opens, click the 'Print Report' button to print an A4 copy.",
      },
    ],
  },
  {
    slug: "boesl-jordan-medical-checkup-dhaka-guide",
    title: "BOESL Jordan Medical Check-Up Guide for Bangladesh Applicants",
    metaTitle: "BOESL Jordan Medical Check-Up Guide | AL Doha Medical Center Bangladesh",
    description:
      "Guide for BOESL Jordan applicants in Bangladesh: what documents to bring, medical tests included, and how to check your report online.",
    keywords:
      "BOESL Jordan medical checkup Bangladesh, BOESL approved medical center Dhaka, Jordan visa medical test Bangladesh",
    category: "BOESL Jordan",
    readTime: "4 min read",
    publishedDate: "2026-01-14",
    image: "/gallery/laboratory.jpg",
    excerpt:
      "Selected by BOESL for work in Jordan? Here is what you need to bring, which tests are done, and how to check your result online.",
    sections: [
      {
        heading: "BOESL Approved Center for Jordan",
        paragraphs: [
          "AL Doha Medical Center in Banani, Dhaka is officially BOESL approved for Jordan employment medical check-ups. Applicants from every district of Bangladesh visit our center to complete their tests in one place.",
        ],
      },
      {
        heading: "Documents to Bring",
        paragraphs: ["Please bring these items when you come to our center:"],
        bullets: [
          "Original valid Bangladesh Passport.",
          "Printed BOESL selection or medical referral slip.",
          "NID photocopy (if mentioned on your BOESL slip).",
          "Eyeglasses if you wear them.",
        ],
      },
      {
        heading: "Tests Done During the Check-Up",
        paragraphs: [
          "The check-up includes photo and fingerprint registration, physical exam, eye test, blood and urine lab tests, infectious disease screening, and a digital chest X-ray.",
        ],
      },
    ],
    faqs: [
      {
        q: "Where is AL Doha Medical Center located?",
        a: "House-82, Dengue Miah Mension, South (1st Floor), Sainik Club, Banani, Dhaka-1213.",
      },
      {
        q: "How do I check my BOESL Jordan medical result?",
        a: "Enter your Passport Number or Medical ID in the search box on our home page.",
      },
    ],
  },
  {
    slug: "foreign-employment-medical-tests-banani-dhaka",
    title: "Overseas Job Medical Test List in Bangladesh",
    metaTitle: "Overseas Job Medical Test List in Bangladesh | AL Doha Medical Center",
    description:
      "Simple list of physical exams, blood tests, urine tests, and chest X-ray done during foreign employment medical check-ups in Bangladesh.",
    keywords:
      "foreign employment medical test list Bangladesh, overseas medical checkup tests, blood test chest x-ray medical center",
    category: "Medical Guide",
    readTime: "4 min read",
    publishedDate: "2026-01-18",
    image: "/gallery/xray-room.jpg",
    excerpt:
      "Here is the full list of doctor check-ups, lab tests, and chest X-ray done during an overseas employment medical exam.",
    sections: [
      {
        heading: "1. Doctor & Eye Check-Up",
        paragraphs: ["Our doctor checks your basic physical health and eyesight:"],
        bullets: [
          "Height, weight, pulse, and blood pressure.",
          "Heart, lungs, ears, nose, throat, and general body check.",
          "Distant and near eye vision test.",
        ],
      },
      {
        heading: "2. Blood & Urine Lab Tests",
        paragraphs: ["Our in-house laboratory checks your blood and urine samples for:"],
        bullets: [
          "Haemoglobin (Hb%), Blood Group, Malaria, and Microfilaria.",
          "Blood Sugar, Liver (S. Bilirubin, SGPT, SGOT), and Kidney (Creatinine).",
          "HIV I & II, Hepatitis B (HBsAg), Hepatitis C (Anti-HCV), VDRL, and TPHA.",
          "Urine Sugar, Albumin, and pregnancy test when needed.",
        ],
      },
      {
        heading: "3. Digital Chest X-Ray",
        paragraphs: [
          "A standard digital chest X-ray (P/A view) is taken to check lung and chest health.",
        ],
      },
    ],
    faqs: [
      {
        q: "Are all tests done in the same building?",
        a: "Yes. Registration, lab sample collection, digital X-ray, and doctor examination are all inside our Banani center.",
      },
    ],
  },
  {
    slug: "causes-of-medical-unfit-or-held-up-bangladesh",
    title: "Why Medical Reports Become Unfit or Held Up",
    metaTitle: "Why Overseas Medical Reports Become Unfit or Held Up | AL Doha Medical Center",
    description:
      "Plain explanation of the difference between Held Up and Unfit results and common health reasons behind them.",
    keywords:
      "medical unfit reasons Bangladesh, held up medical report meaning, overseas medical fitness Bangladesh",
    category: "Medical Guide",
    readTime: "3 min read",
    publishedDate: "2026-01-22",
    image: "/gallery/laboratory.jpg",
    excerpt:
      "Learn the difference between HELD UP and UNFIT medical results and what causes delays during overseas health check-ups.",
    sections: [
      {
        heading: "Held Up vs. Unfit",
        paragraphs: [
          "HELD UP means a temporary result—such as high blood pressure, high sugar, or a chest X-ray that needs a second look—must be checked again before a final answer.",
          "UNFIT means confirmed tests found a health condition that does not pass the receiving country's rules.",
        ],
      },
      {
        heading: "Common Causes",
        paragraphs: ["The most common reasons for Held Up or Unfit results include:"],
        bullets: [
          "Positive Hepatitis B, Hepatitis C, HIV, or untreated VDRL/TPHA.",
          "Active TB or serious lung marks on chest X-ray.",
          "Uncontrolled high blood pressure or blood sugar.",
          "Very high liver or kidney lab readings.",
          "Forgetting to bring prescription glasses for the eye test.",
        ],
      },
    ],
    faqs: [
      {
        q: "Can a Held Up report become FIT later?",
        a: "Yes, if the issue was temporary and the follow-up test clears, the doctor can update the final status.",
      },
    ],
  },
  {
    slug: "prepare-for-overseas-medical-checkup-bangladesh",
    title: "How to Prepare Before Your Overseas Medical Check-Up",
    metaTitle: "How to Prepare Before Your Overseas Medical Check-Up | AL Doha Medical Center",
    description:
      "Simple checklist before visiting AL Doha Medical Center: rest, water, food, and what documents to carry.",
    keywords:
      "prepare for overseas medical checkup Bangladesh, foreign medical test tips, visa medical checklist Bangladesh",
    category: "Preparation",
    readTime: "3 min read",
    publishedDate: "2026-01-26",
    image: "/gallery/reception.jpg",
    excerpt:
      "A few simple steps the night before and morning of your test help keep your check-up smooth and your readings accurate.",
    sections: [
      {
        heading: "Before You Come",
        paragraphs: ["Follow these simple habits before your check-up day:"],
        bullets: [
          "Sleep 7 to 8 hours the night before.",
          "Drink clean water and avoid heavy, very oily, or sugary meals.",
          "Avoid energy drinks or smoking on the test morning so blood pressure stays steady.",
        ],
      },
      {
        heading: "What to Bring",
        paragraphs: ["Double-check your documents before leaving home:"],
        bullets: [
          "Your original valid passport and a photocopy of the first page.",
          "Job visa slip or agency slip (if applicable).",
          "Eyeglasses if you use them.",
        ],
      },
    ],
    faqs: [
      {
        q: "Do I need an appointment first?",
        a: "No appointment is required. Walk in Saturday to Thursday from 9:00 AM to 6:00 PM, or call 01646560492.",
      },
    ],
  },
  {
    slug: "govt-approved-medical-center-dhaka-worldwide-visa",
    title: "Overseas Medical Check-Up Center Serving All Over Bangladesh",
    metaTitle: "Overseas Medical Check-Up Center for Bangladesh | AL Doha Medical Center",
    description:
      "How AL Doha Medical Center in Banani, Dhaka serves overseas job seekers and travelers from all 64 districts of Bangladesh.",
    keywords:
      "overseas medical center Bangladesh, government approved medical center Dhaka, worldwide visa medical checkup Bangladesh",
    category: "Medical Guide",
    readTime: "3 min read",
    publishedDate: "2026-02-01",
    image: "/gallery/xray-room.jpg",
    excerpt:
      "Workers and travelers from every district of Bangladesh visit AL Doha Medical Center in Banani for reliable overseas medical reports.",
    sections: [
      {
        heading: "Serving Applicants Across Bangladesh",
        paragraphs: [
          "People travel from Chattogram, Sylhet, Cumilla, Rajshahi, Khulna, Barishal, Rangpur, Mymensingh, and every other district of Bangladesh to complete their overseas medical tests in Dhaka.",
          "AL Doha Medical Center provides check-ups for BOESL Jordan applicants as well as workers and travelers going to destinations worldwide.",
        ],
      },
      {
        heading: "Easy Location & Online Report Access",
        paragraphs: [
          "Our center at House-82, Sainik Club, Banani is right beside Dhaka Airport Road, making travel easy from major bus terminals and the airport. Once your test is done, you can check your report online from your hometown without returning just to ask for results.",
        ],
      },
    ],
    faqs: [
      {
        q: "Do you serve people outside Dhaka?",
        a: "Yes. We serve applicants coming from all 64 districts of Bangladesh.",
      },
    ],
  },
];

export function getBlogPostBySlug(slug: string): BlogPost | undefined {
  return BLOG_POSTS.find((p) => p.slug === slug);
}
