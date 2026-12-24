import Link from "next/link";
import { SiteFooter, SiteNav } from "./site";

export const legalContact = "tomiwa.tresh@gmail.com";
export const legalUpdated = "24 December 2026";

type Section = {
  title: string;
  paragraphs?: string[];
  items?: string[];
};

export function LegalPage({
  eyebrow,
  title,
  intro,
  sections,
}: {
  eyebrow: string;
  title: string;
  intro: string;
  sections: Section[];
}) {
  return (
    <div>
      <SiteNav />
      <main className="wrap">
        <section className="page-head">
          <p className="eyebrow">{eyebrow}</p>
          <h1>{title}</h1>
          <p>{intro}</p>
          <p style={{ marginTop: 18, fontSize: 15 }}>Last updated: {legalUpdated}</p>
        </section>

        <article style={{ maxWidth: 820, paddingBottom: 96, color: "var(--text)" }}>
          {sections.map((section) => (
            <section key={section.title} style={{ marginTop: 44 }}>
              <h2 style={{ fontSize: 28, margin: "0 0 14px" }}>{section.title}</h2>
              {section.paragraphs?.map((paragraph) => (
                <p key={paragraph} style={{ color: "var(--text-muted)", fontSize: 17, lineHeight: 1.7, margin: "0 0 14px" }}>
                  {paragraph}
                </p>
              ))}
              {section.items && (
                <ul style={{ color: "var(--text-muted)", fontSize: 17, lineHeight: 1.7, margin: "0 0 14px", paddingLeft: 24 }}>
                  {section.items.map((item) => <li key={item} style={{ marginBottom: 8 }}>{item}</li>)}
                </ul>
              )}
            </section>
          ))}

          <section style={{ marginTop: 56, padding: 24, border: "1px solid var(--line)", borderRadius: 24, background: "var(--surface-soft)" }}>
            <h2 style={{ fontSize: 24, margin: "0 0 10px" }}>Questions</h2>
            <p style={{ color: "var(--text-muted)", fontSize: 17, lineHeight: 1.7, margin: 0 }}>
              Email <a href={`mailto:${legalContact}`} style={{ fontWeight: 700 }}>{legalContact}</a>. Never send your private key, PIN, claim link, or one-time code. Anyway will never ask for them.
            </p>
            <p style={{ margin: "18px 0 0" }}>
              <Link href="/privacy" className="btn-link">Privacy Policy</Link>
              <span aria-hidden="true"> · </span>
              <Link href="/terms" className="btn-link">Terms of Service</Link>
            </p>
          </section>
        </article>
      </main>
      <SiteFooter />
    </div>
  );
}
