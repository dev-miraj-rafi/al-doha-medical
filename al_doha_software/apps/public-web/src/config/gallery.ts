export interface GalleryImageItem {
  id: string;
  src: string;
  title: string;
  category: "Reception" | "Laboratory" | "Radiology" | "Facility";
  caption: string;
}

/**
 * Central gallery manifest — replace the files inside public/gallery/ with your
 * final HD clinic photographs anytime without editing any React code.
 */
export const GALLERY_IMAGES: GalleryImageItem[] = [
  {
    id: "reception",
    src: "/gallery/reception.jpg",
    title: "Reception & Registration Desk",
    category: "Reception",
    caption: "Fast passport verification and biometric registration counter at Banani, Dhaka.",
  },
  {
    id: "laboratory",
    src: "/gallery/laboratory.jpg",
    title: "Automated Pathology Laboratory",
    category: "Laboratory",
    caption: "Modern clinical biochemistry, hematology, and infectious serology analyzers.",
  },
  {
    id: "xray-room",
    src: "/gallery/xray-room.jpg",
    title: "Digital Chest X-Ray Suite",
    category: "Radiology",
    caption: "High-resolution digital P/A chest radiography unit for overseas health screening.",
  },
];
