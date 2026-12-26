import { Clock, ExternalLink, MapPin, MessageCircle, Navigation, Phone } from "lucide-react";
import { PageBanner } from "../components/PageBanner";
import { Reveal } from "../components/Reveal";
import { SeoHead } from "../components/SeoHead";
import { buildClinicJsonLd, CLINIC } from "../config/clinic";

export function ContactPage() {
  return (
    <div>
      <SeoHead
        title="Contact & Location Map | AL Doha Medical Center Banani, Dhaka"
        description="Visit AL Doha Medical Center at House-82, Dengue Miah Mension, South (1st Floor), Sainik Club, Banani, Dhaka-1213. Call or WhatsApp 01646560492 (Sat–Thu, 9:00 AM – 6:00 PM)."
        path="/contact"
        keywords="AL Doha Medical Center address, AL Doha Medical Center phone number, Banani Sainik Club medical center contact, Dhaka overseas medical center map"
        jsonLd={buildClinicJsonLd()}
      />

      <PageBanner
        badge="Banani, Dhaka-1213"
        title="Contact AL Doha Medical Center"
        subtitle="Reach our front desk by phone or WhatsApp, or visit us directly beside Sainik Club in Banani, Dhaka."
        breadcrumb="Contact"
      />

      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        {/* Direct Contact Cards */}
        <div className="grid gap-5 md:grid-cols-3">
          <Reveal>
            <div className="flex h-full flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
              <div>
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                  <Phone className="h-5 w-5" />
                </div>
                <h2 className="mt-4 text-base font-extrabold text-slate-900">Phone &amp; Desk</h2>
                <p className="mt-1 text-xs text-slate-600">
                  Call our reception desk directly for check-up inquiries and report assistance.
                </p>
                <a
                  href={`tel:${CLINIC.phoneTel}`}
                  className="mt-3 block font-mono text-lg font-extrabold text-brand-700 hover:underline"
                >
                  {CLINIC.phoneDisplay}
                </a>
              </div>
              <a
                href={`tel:${CLINIC.phoneTel}`}
                className="mt-5 inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 text-xs font-bold text-white hover:bg-brand-700"
              >
                <Phone className="h-4 w-4" /> Call Now
              </a>
            </div>
          </Reveal>

          <Reveal delayMs={70}>
            <div className="flex h-full flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
              <div>
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                  <MessageCircle className="h-5 w-5" />
                </div>
                <h2 className="mt-4 text-base font-extrabold text-slate-900">WhatsApp Support</h2>
                <p className="mt-1 text-xs text-slate-600">
                  Message us on WhatsApp for quick directions, document queries, or visiting hours.
                </p>
                <div className="mt-3 font-mono text-lg font-extrabold text-emerald-700">
                  {CLINIC.phoneRaw}
                </div>
              </div>
              <a
                href={CLINIC.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-5 inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-700"
              >
                <MessageCircle className="h-4 w-4" /> Chat on WhatsApp
              </a>
            </div>
          </Reveal>

          <Reveal delayMs={140}>
            <div className="flex h-full flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
              <div>
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-brand-600">
                  <Clock className="h-5 w-5" />
                </div>
                <h2 className="mt-4 text-base font-extrabold text-slate-900">Visiting Hours</h2>
                <p className="mt-1 text-xs text-slate-600">
                  Walk-in medical examinations and report collection open 6 days a week.
                </p>
                <div className="mt-3 text-sm font-bold text-slate-900">{CLINIC.hours}</div>
                <div className="mt-0.5 text-xs font-semibold text-red-600">{CLINIC.closedDay}</div>
              </div>
              <a
                href={CLINIC.googleMapsShortUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-5 inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-800 hover:bg-slate-50"
              >
                <Navigation className="h-4 w-4 text-brand-600" /> Open Google Maps
              </a>
            </div>
          </Reveal>
        </div>

        {/* Full Address & Embedded Google Map */}
        <Reveal className="mt-8">
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-md">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-6 py-4">
              <div className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" />
                <div>
                  <div className="text-sm font-extrabold text-slate-900">
                    AL Doha Medical Center — Official Location
                  </div>
                  <div className="text-xs text-slate-600">{CLINIC.address}</div>
                </div>
              </div>
              <a
                href={CLINIC.googleMapsShortUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-brand-700"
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
              className="h-[400px] w-full border-0 sm:h-[460px]"
            />
          </div>
        </Reveal>

        {/* Landmark Directions */}
        <Reveal className="mt-8">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <h2 className="text-base font-extrabold text-slate-900">How to Reach Us Easily</h2>
            <div className="mt-4 grid gap-4 text-xs leading-relaxed text-slate-600 sm:grid-cols-3 sm:text-sm">
              <div className="rounded-xl bg-slate-50 p-4">
                <div className="font-bold text-slate-900">From Kakoli / Banani Bus Stand</div>
                <p className="mt-1">
                  Just a short distance from Kakoli crossing toward Sainik Club on the main Banani
                  corridor (House-82, Dengue Miah Mension, South, 1st Floor).
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-4">
                <div className="font-bold text-slate-900">From Mohakhali / Amtoli</div>
                <p className="mt-1">
                  Head north along Airport Road past Amtoli toward Sainik Club, Banani. Easily
                  accessible by bus, CNG, or ride-share.
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-4">
                <div className="font-bold text-slate-900">From Dhaka Airport / Uttara</div>
                <p className="mt-1">
                  Travel south down Airport Road directly to Sainik Club / Banani — approximately
                  15–25 minutes depending on traffic.
                </p>
              </div>
            </div>
          </div>
        </Reveal>
      </section>
    </div>
  );
}
