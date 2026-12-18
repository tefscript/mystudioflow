import { Marca } from "@/components/Marca";

export function LegalPage({
  title,
  updated,
  sections,
}: Readonly<{ title: string; updated: string; sections: [string, string[]][] }>) {
  return (
    <div className="min-h-screen bg-brand-50 px-5 py-8 md:py-12">
      <main className="mx-auto max-w-2xl">
        <Marca className="mb-10" />
        <h1 className="font-serif text-3xl font-semibold md:text-4xl">{title}</h1>
        <p className="mt-2 text-sm text-brand-900/80">Atualizado em {updated}</p>
        {sections.map(([heading, paragraphs]) => (
          <section key={heading} className="mt-9">
            <h2 className="font-serif text-xl font-semibold">{heading}</h2>
            {paragraphs.map((p) => (
              <p key={p} className="mt-3 leading-relaxed">
                {p}
              </p>
            ))}
          </section>
        ))}
      </main>
    </div>
  );
}
