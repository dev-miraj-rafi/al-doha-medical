import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, BookOpen, Clock, Search } from "lucide-react";
import { PageBanner } from "../components/PageBanner";
import { Reveal } from "../components/Reveal";
import { SeoHead } from "../components/SeoHead";
import { BLOG_POSTS, type BlogPost } from "../config/blogPosts";
import { buildClinicJsonLd } from "../config/clinic";

const CATEGORIES: Array<"All" | BlogPost["category"]> = [
  "All",
  "Report Check",
  "BOESL Jordan",
  "Medical Guide",
  "Preparation",
];

export function BlogPage() {
  const [category, setCategory] = useState<"All" | BlogPost["category"]>("All");
  const [query, setQuery] = useState("");

  const filtered = BLOG_POSTS.filter((post) => {
    const matchCategory = category === "All" || post.category === category;
    const q = query.trim().toLowerCase();
    const matchQuery =
      !q ||
      post.title.toLowerCase().includes(q) ||
      post.excerpt.toLowerCase().includes(q) ||
      post.keywords.toLowerCase().includes(q);
    return matchCategory && matchQuery;
  });

  return (
    <div>
      <SeoHead
        title="Overseas Medical Guides & Bangladesh Visa Health Blog | AL Doha Medical Center"
        description="Helpful Bangladesh guides on overseas medical report check online, BOESL Jordan medical check-up in Dhaka, foreign job medical test list, and fitness preparation."
        path="/blog"
        keywords="overseas medical blog Bangladesh, BOESL Jordan medical guide, check medical report online Bangladesh, foreign job medical test list Dhaka"
        jsonLd={buildClinicJsonLd()}
      />

      <PageBanner
        badge="Bangladesh Overseas Health Guides"
        title="Medical Information & Blog"
        subtitle="Clear, practical guides for Bangladeshi applicants covering online medical report checking, BOESL Jordan requirements, test lists, and exam preparation."
        breadcrumb="Blog"
      />

      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        {/* Filter & Search Bar */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-2">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`rounded-full px-4 py-2 text-xs font-bold transition-colors ${
                  category === cat
                    ? "bg-brand-600 text-white shadow-sm"
                    : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search medical guides..."
              aria-label="Search medical guides"
              className="h-10 w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 text-xs font-medium text-slate-900 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/20"
            />
          </div>
        </div>

        {/* Articles Grid */}
        {filtered.length === 0 ? (
          <div className="mt-10 rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-600">
            No matching articles found. Try clearing your search filter.
          </div>
        ) : (
          <div className="mt-8 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {filtered.map((post, idx) => (
              <Reveal key={post.slug} delayMs={idx * 60}>
                <article className="group flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs transition-all duration-300 hover:-translate-y-1 hover:border-brand-300 hover:shadow-xl">
                  <Link to={`/blog/${post.slug}`} className="block overflow-hidden bg-slate-100">
                    <div className="relative aspect-[16/10] overflow-hidden">
                      <img
                        src={post.image}
                        alt={post.title}
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                      <span className="absolute left-3 top-3 rounded-full bg-brand-900/85 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-white backdrop-blur">
                        {post.category}
                      </span>
                    </div>
                  </Link>
                  <div className="flex flex-1 flex-col p-5">
                    <div className="flex items-center gap-3 text-[11px] font-semibold text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" /> {post.readTime}
                      </span>
                      <span>&middot;</span>
                      <span className="inline-flex items-center gap-1">
                        <BookOpen className="h-3.5 w-3.5" /> {post.publishedDate}
                      </span>
                    </div>
                    <h2 className="mt-2.5 text-base font-extrabold leading-snug text-slate-900 group-hover:text-brand-600">
                      <Link to={`/blog/${post.slug}`}>{post.title}</Link>
                    </h2>
                    <p className="mt-2 flex-1 text-xs leading-relaxed text-slate-600">
                      {post.excerpt}
                    </p>
                    <Link
                      to={`/blog/${post.slug}`}
                      className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold text-brand-600 hover:text-brand-700"
                    >
                      <span>Read Full Guide</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </article>
              </Reveal>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
