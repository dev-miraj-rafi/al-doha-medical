import { Clock, ExternalLink, MapPin, MessageCircle, Navigation, Phone } from "lucide-react";
import { PageBanner } from "../components/PageBanner";
import { Reveal } from "../components/Reveal";
import { SeoHead } from "../components/SeoHead";
import { buildClinicJsonLd, CLINIC } from "../config/clinic";

export function ContactPage() {
  return (
    <div>
      <SeoHead
        title="Contact Us | AL Doha Medical Center Banani, Dhaka"
        description="Visit AL Doha Medical Center at House-82, Dengue Miah Mension, South (1st Floor), Sainik Club, Banani, Dhaka-1213. Call or WhatsApp 01646560492 (Sat–Thu, 9:00 AM – 6:00 PM)."
        path="/contact"
        keywords="AL Doha Medical Center address, AL Doha Medical Center phone, Banani Sainik Club medical center contact"
        jsonLd={buildClinicJsonLd()}
      />

      <PageBanner
        title="Contact Us"
        subtitle="Call or message us on WhatsApp, or visit our center beside Sainik Club in Banani, Dhaka."
        breadcrumb="Contact"
      />

      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-5 md:grid-cols-3">
          <Reveal>
            <div className="flex h-full flex-col justify-between rounded-xl border border-slate-200 bg-white p-6">
              <div>
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#EAF1FB] text-[#0041A2]">
                  <Phone className="h-5 w-5" />
                </div>
                <h2 className="mt-4 text-base font-extrabold text-[#0B2C5F]">Phone</h2>
                <p className="mt-1 text-xs text-slate-600">
                  Call our reception desk for check-up details or report help.
                </p>
                <a
                  href={`tel:${CLINIC.phoneTel}`}
                  className="mt-3 block font-mono text-lg font-extrabold text-[#0041A2] hover:underline"
                >
                  {CLINIC.phoneDisplay}
                </a>
              </div>
              <a
                href={`tel:${CLINIC.phoneTel}`}
                className="mt-5 inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#0041A2] px-4 text-xs font-bold text-white hover:bg-[#00317D]"
              >
                <Phone className="h-4 w-4" /> Call Now
              </a>
            </div>
          </Reveal>

          <Reveal delayMs={60}>
            <div className="flex h-full flex-col justify-between rounded-xl border border-slate-200 bg-white p-6">
              <div>
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 text-[#0B6B3A]">
                  <MessageCircle className="h-5 w-5" />
                </div>
                <h2 className="mt-4 text-base font-extrabold text-[#0B2C5F]">WhatsApp</h2>
                <p className="mt-1 text-xs text-slate-600">
                  Send us a message on WhatsApp for directions or test information.
                </p>
                <div className="mt-3 font-mono text-lg font-extrabold text-[#0B6B3A]">
                  {CLINIC.phoneRaw}
                </div>
              </div>
              <a
                href={CLINIC.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-5 inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#0B6B3A] px-4 text-xs font-bold text-white hover:bg-[#08552E]"
              >
                <MessageCircle className="h-4 w-4" /> Message on WhatsApp
              </a>
            </div>
          </Reveal>

          <Reveal delayMs={120}>
            <div className="flex h-full flex-col justify-between rounded-xl border border-slate-200 bg-white p-6">
              <div>
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#EAF1FB] text-[#0041A2]">
                  <Clock className="h-5 w-5" />
                </div>
                <h2 className="mt-4 text-base font-extrabold text-[#0B2C5F]">Opening Hours</h2>
                <p className="mt-1 text-xs text-slate-600">
                  Walk-in check-ups and report collection open 6 days a week.
                </p>
                <div className="mt-3 text-sm font-bold text-slate-900">{CLINIC.hours}</div>
                <div className="mt-0.5 text-xs font-semibold text-red-600">{CLINIC.closedDay}</div>
              </div>
              <a
                href={CLINIC.googleMapsShortUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-5 inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-xs font-bold text-slate-800 hover:bg-slate-50"
              >
                <Navigation className="h-4 w-4 text-[#0041A2]" /> Open Google Maps
              </a>
            </div>
          </Reveal>
        </div>

        {/* Map */}
        <Reveal className="mt-8">
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-6 py-4">
              <div className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-[#0041A2]" />
                <div>
                  <div className="text-sm font-extrabold text-slate-900">
                    AL Doha Medical Center
                  </div>
                  <div className="text-xs text-slate-600">{CLINIC.address}</div>
                </div>
              </div>
              <a
                href={CLINIC.googleMapsShortUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0041A2] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#00317D]"
              >
                <span>Open in Google Maps</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
            <iframe
              title="AL Doha Medical Center Banani Location Map"
              src={CLINIC.googleMapsEmbedUrl}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              className="h-[380px] w-full border-0 sm:h-[440px]"
            />
          </div>
        </Reveal>

        {/* Simple Directions */}
        <Reveal className="mt-8">
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <h2 className="text-base font-extrabold text-[#0B2C5F]">How to Reach Our Center</h2>
            <div className="mt-4 grid gap-4 text-xs leading-relaxed text-slate-600 sm:grid-cols-3 sm:text-sm">
              <div className="rounded-lg bg-slate-50 p-4">
                <div className="font-bold text-slate-900">From Kakoli / Banani</div>
                <p className="mt-1">
                  Very close to Kakoli crossing toward Sainik Club (House-82, Dengue Miah Mension,
                  South, 1st Floor).
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 p-4">
                <div className="font-bold text-slate-900">From Mohakhali Bus Terminal</div>
                <p className="mt-1">
                  Go north on Airport Road past Amtoli toward Sainik Club, Banani by bus or CNG.
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 p-4">
                <div className="font-bold text-slate-900">From Airport / Uttara</div>
                <p className="mt-1">
                  Come south along Airport Road straight to Sainik Club, Banani.
                </p>
              </div>
            </div>
          </div>
        </Reveal>
      </section>
    </div>
  );
}
