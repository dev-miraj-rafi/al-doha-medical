export interface GalleryImageItem {
  id: string;
  src: string;
  title: string;
  category: "Reception" | "Laboratory" | "Radiology" | "Facility";
  caption: string;
}

/**
 * Central gallery manifest — replace the files inside public/gallery/ with your
 * final HD photographs anytime without editing any React code.
 */
export const GALLERY_IMAGES: GalleryImageItem[] = [
  {
    id: "reception",
    src: "/gallery/reception.jpg",
    title: "Reception & Registration Desk",
    category: "Reception",
    caption: "Passport verification and biometric registration counter at AL Doha Medical Center.",
  },
  {
    id: "reception-hall",
    src: "/gallery/reception-hall.jpg",
    title: "Waiting Lounge & Reception Hall",
    category: "Reception",
    caption: "Spacious air-conditioned seating hall for overseas medical applicants in Banani, Dhaka.",
  },
  {
    id: "laboratory",
    src: "/gallery/laboratory.jpg",
    title: "Pathology Laboratory",
    category: "Laboratory",
    caption: "Automated blood biochemistry, hematology, and infectious disease screening lab.",
  },
  {
    id: "xray-room",
    src: "/gallery/xray-room.jpg",
    title: "Digital Chest X-Ray Suite",
    category: "Radiology",
    caption: "Digital P/A chest X-ray room for overseas medical health screening.",
  },
];
