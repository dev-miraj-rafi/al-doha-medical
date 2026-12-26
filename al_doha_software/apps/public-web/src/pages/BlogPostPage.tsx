import { Link, Navigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  HelpCircle,
  Phone,
  Search,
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
        author: { "@type": "Organization", name: CLINIC.name },
        publisher: { "@type": "Organization", name: CLINIC.name, url: SITE_URL },
        mainEntityOfPage: `${SITE_URL}/blog/${post.slug}`,
      },
      ...(post.faqs.length > 0
        ? [
            {
              "@type": "FAQPage",
              mainEntity: post.faqs.map((f) => ({
                "@type": "Question",
                name: f.q,
                acceptedAnswer: { "@type": "Answer", text: f.a },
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

      <section className="border-b border-slate-200 bg-[#0B2C5F] text-white">
        <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
          <Link
            to="/blog"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-200 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Blog
          </Link>
          <div className="mt-4 flex flex-wrap items-center gap-3 text-xs font-semibold text-blue-200">
            <span className="rounded bg-white/15 px-2.5 py-0.5 text-white">{post.category}</span>
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" /> {post.readTime}
            </span>
            <span>{post.publishedDate}</span>
          </div>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
            {post.title}
          </h1>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-blue-100">{post.excerpt}</p>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid gap-8 lg:grid-cols-12">
          <article className="space-y-6 lg:col-span-8">
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <img
                src={post.image}
                alt={post.title}
                className="aspect-[16/9] w-full object-cover"
              />
            </div>

            <div className="space-y-7 rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
              {post.sections.map((section) => (
                <div key={section.heading} className="space-y-2.5">
                  <h2 className="text-lg font-extrabold text-[#0B2C5F] sm:text-xl">
                    {section.heading}
                  </h2>
                  {section.paragraphs.map((para, i) => (
                    <p key={i} className="text-sm leading-relaxed text-slate-700 sm:text-[15px]">
                      {para}
                    </p>
                  ))}
                  {section.bullets && (
                    <ul className="space-y-2 pt-1 text-sm text-slate-700">
                      {section.bullets.map((b) => (
                        <li key={b} className="flex items-start gap-2.5">
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0B6B3A]" />
                          <span>{b}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}

              {post.faqs.length > 0 && (
                <div className="border-t border-slate-200 pt-6">
                  <div className="flex items-center gap-2 text-[#0B2C5F]">
                    <HelpCircle className="h-5 w-5 text-[#0041A2]" />
                    <h2 className="text-lg font-extrabold">Common Questions</h2>
                  </div>
                  <div className="mt-4 space-y-3">
                    {post.faqs.map((faq) => (
                      <div
                        key={faq.q}
                        className="rounded-lg border border-slate-200 bg-[#F7F9FC] p-4"
                      >
                        <h3 className="text-sm font-bold text-slate-900">{faq.q}</h3>
                        <p className="mt-1 text-xs leading-relaxed text-slate-600 sm:text-sm">
                          {faq.a}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </article>

          <aside className="space-y-5 lg:col-span-4">
            <div className="sticky top-24 space-y-5">
              <div className="rounded-xl bg-[#0B2C5F] p-6 text-white">
                <h3 className="text-base font-extrabold">Check Your Medical Report</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-blue-100">
                  Enter your Passport Number or Medical ID to see your medical status and report
                  online.
                </p>
                <Link
                  to="/#report-check"
                  className="mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-white px-4 text-xs font-bold text-[#0B2C5F] hover:bg-blue-50"
                >
                  <Search className="h-4 w-4" /> Check Report Online
                </Link>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <h3 className="text-sm font-extrabold text-[#0B2C5F]">Contact Our Desk</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{CLINIC.address}</p>
                <p className="mt-1.5 text-xs font-semibold text-slate-700">
                  {CLINIC.hours} ({CLINIC.closedDay})
                </p>
                <a
                  href={`tel:${CLINIC.phoneTel}`}
                  className="mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#0041A2] px-4 text-xs font-bold text-white hover:bg-[#00317D]"
                >
                  <Phone className="h-3.5 w-3.5" /> Call {CLINIC.phoneRaw}
                </a>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <h3 className="text-sm font-extrabold text-[#0B2C5F]">More Guides</h3>
                <ul className="mt-3 space-y-3">
                  {related.map((item) => (
                    <li
                      key={item.slug}
                      className="border-b border-slate-100 pb-3 last:border-0 last:pb-0"
                    >
                      <Link
                        to={`/blog/${item.slug}`}
                        className="block text-xs font-bold leading-snug text-slate-800 hover:text-[#0041A2]"
                      >
                        <span>{item.title}</span>
                        <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-[#0041A2]">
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
