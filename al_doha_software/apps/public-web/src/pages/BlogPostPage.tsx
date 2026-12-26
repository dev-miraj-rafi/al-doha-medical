import { Link, Navigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileSearch,
  HelpCircle,
  Phone,
} from "lucide-react";
import { SeoHead } from "../components/SeoHead";
import { BLOG_POSTS, getBlogPostBySlug } from "../config/blogPosts";
import { CLINIC, SITE_URL } from "../config/clinic";

export function BlogPostPage() {
  const { slug } = useParams<{ slug: string }>();
  const post = slug ? getBlogPostBySlug(slug) : undefined;

  if (!post) {
    return <Navigate to="/blog" replace />;
  }

  const related = BLOG_POSTS.filter((p) => p.slug !== post.slug).slice(0, 3);

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Article",
        headline: post.title,
        description: post.description,
        datePublished: post.publishedDate,
        author: {
          "@type": "Organization",
          name: CLINIC.name,
        },
        publisher: {
          "@type": "Organization",
          name: CLINIC.name,
          url: SITE_URL,
        },
        mainEntityOfPage: `${SITE_URL}/blog/${post.slug}`,
      },
      ...(post.faqs.length > 0
        ? [
            {
              "@type": "FAQPage",
              mainEntity: post.faqs.map((f) => ({
                "@type": "Question",
                name: f.q,
                acceptedAnswer: {
                  "@type": "Answer",
                  text: f.a,
                },
              })),
            },
          ]
        : []),
    ],
  };

  return (
    <div>
      <SeoHead
        title={post.metaTitle}
        description={post.description}
        path={`/blog/${post.slug}`}
        keywords={post.keywords}
        jsonLd={jsonLd}
      />

      {/* Article Hero */}
      <section className="bg-gradient-to-br from-brand-900 via-[#042f78] to-brand-700 text-white">
        <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
          <Link
            to="/blog"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-200 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to All Medical Guides
          </Link>
          <div className="mt-4 flex flex-wrap items-center gap-3 text-xs font-semibold text-blue-200">
            <span className="rounded-full bg-white/15 px-3 py-1 text-white">{post.category}</span>
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" /> {post.readTime}
            </span>
            <span>Updated {post.publishedDate}</span>
          </div>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-white sm:text-4xl">
            {post.title}
          </h1>
          <p className="mt-3 max-w-3xl text-sm leading-relaxed text-blue-100 sm:text-base">
            {post.excerpt}
          </p>
        </div>
      </section>

      {/* Body + Sidebar */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-8 lg:grid-cols-12">
          <article className="space-y-8 lg:col-span-8">
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <img
                src={post.image}
                alt={post.title}
                className="aspect-[16/9] w-full object-cover"
              />
            </div>

            <div className="space-y-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
              {post.sections.map((section) => (
                <div key={section.heading} className="space-y-3">
                  <h2 className="text-xl font-extrabold text-slate-900">{section.heading}</h2>
                  {section.paragraphs.map((para, i) => (
                    <p key={i} className="text-sm leading-relaxed text-slate-700 sm:text-[15px]">
                      {para}
                    </p>
                  ))}
                  {section.bullets && (
                    <ul className="space-y-2.5 pt-1 text-sm text-slate-700">
                      {section.bullets.map((b) => (
                        <li key={b} className="flex items-start gap-2.5">
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                          <span>{b}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}

              {/* FAQ Section */}
              {post.faqs.length > 0 && (
                <div className="border-t border-slate-200 pt-7">
                  <div className="flex items-center gap-2 text-brand-700">
                    <HelpCircle className="h-5 w-5" />
                    <h2 className="text-lg font-extrabold text-slate-900">
                      Frequently Asked Questions
                    </h2>
                  </div>
                  <div className="mt-4 space-y-4">
                    {post.faqs.map((faq) => (
                      <div
                        key={faq.q}
                        className="rounded-xl border border-slate-200 bg-slate-50/70 p-4"
                      >
                        <h3 className="text-sm font-bold text-slate-900">{faq.q}</h3>
                        <p className="mt-1.5 text-xs leading-relaxed text-slate-600 sm:text-sm">
                          {faq.a}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </article>

          {/* Sticky Sidebar CTA */}
          <aside className="space-y-6 lg:col-span-4">
            <div className="sticky top-24 space-y-6">
              <div className="rounded-2xl bg-brand-900 p-6 text-white shadow-md">
                <h3 className="text-base font-extrabold">Check Your Medical Report Online</h3>
                <p className="mt-2 text-xs leading-relaxed text-blue-200">
                  Have your Passport Number and Medical ID ready? Verify your FIT/UNFIT status and
                  view your official digital report instantly.
                </p>
                <Link
                  to="/#report-check"
                  className="mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-white px-4 text-xs font-bold text-brand-700 hover:bg-blue-50"
                >
                  <FileSearch className="h-4 w-4" /> Go to Online Report Check
                </Link>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <h3 className="text-sm font-extrabold text-slate-900">Need Help in Banani?</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{CLINIC.address}</p>
                <p className="mt-2 text-xs font-semibold text-slate-700">
                  {CLINIC.hours} ({CLINIC.closedDay})
                </p>
                <a
                  href={`tel:${CLINIC.phoneTel}`}
                  className="mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 text-xs font-bold text-white hover:bg-brand-700"
                >
                  <Phone className="h-3.5 w-3.5" /> Call {CLINIC.phoneRaw}
                </a>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <h3 className="text-sm font-extrabold text-slate-900">More Medical Guides</h3>
                <ul className="mt-3 space-y-3">
                  {related.map((item) => (
                    <li key={item.slug} className="border-b border-slate-100 pb-3 last:border-0 last:pb-0">
                      <Link
                        to={`/blog/${item.slug}`}
                        className="group block text-xs font-bold leading-snug text-slate-800 hover:text-brand-600"
                      >
                        <span>{item.title}</span>
                        <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-brand-600">
                          Read <ArrowRight className="h-3 w-3" />
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </aside>
        </div>
      </section>
    </div>
  );
}
