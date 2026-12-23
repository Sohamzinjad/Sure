import { loadCatalogue } from "@/lib/profiles";
export const dynamic = "force-dynamic";

export default async function Home() {
  const catalogue = await loadCatalogue();
  return (
    <main className="min-h-screen bg-[#f6f7ef] text-[#103e34] px-6 py-16 sm:py-24">
      <div className="mx-auto max-w-3xl">
        <header className="flex justify-between items-center border-b border-emerald-900/20 pb-5">
          <strong className="text-xl tracking-tight">Score Coach</strong>
          <span className="text-xs font-semibold uppercase tracking-widest">
            Synthetic data
          </span>
        </header>
        <h1 className="mt-16 text-5xl sm:text-7xl font-serif tracking-tight">
          {catalogue.items.length === 3
            ? "Three credit stories"
            : "Credit stories"}
        </h1>
        <p className="my-6 max-w-lg text-lg">
          Meet the fictional borrowers we’ll use to test Score Coach. Analysis
          and simulations are still in development.
        </p>
        {!catalogue.items.length && <p>No demo reports available.</p>}
        <ol className="mt-12">
          {catalogue.items.map(({ profileId, name, scenario }, i) => (
            <li
              key={profileId}
              className="grid grid-cols-[3rem_1fr] sm:grid-cols-[3rem_9rem_1fr] items-center gap-y-1 border-t border-emerald-900/20 py-6"
            >
              <span className="text-sm font-mono text-emerald-800">
                0{i + 1}
              </span>
              <strong className="text-xl">{name}</strong>
              <span className="col-start-2 sm:col-start-3">{scenario}</span>
            </li>
          ))}
        </ol>
      </div>
    </main>
  );
}
