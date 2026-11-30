import { SITE } from "@/lib/content";

/** Simple text page for legal copy. The wording is a starting template — have it checked for your jurisdiction. */
export function LegalPage({ title, updated, sections }: { title: string; updated: string; sections: { h: string; p: string[] }[] }) {
  return (
    <section className="page page-legal" aria-labelledby="legal-title">
      <h1 className="wk-h1" id="legal-title">
        {title}
      </h1>
      <p className="lg-updated">Last updated {updated}</p>
      {sections.map((s) => (
        <div className="lg-block" key={s.h}>
          <h2>{s.h}</h2>
          {s.p.map((t, i) => (
            <p key={i}>{t}</p>
          ))}
        </div>
      ))}
      <p className="lg-contact">
        Questions: <a href={`mailto:${SITE.email}`}>{SITE.email}</a>
      </p>
    </section>
  );
}
