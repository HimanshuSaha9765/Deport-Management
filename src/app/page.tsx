import { buildProductName } from "@/lib/product-name";
import { currentFY } from "@/lib/fy";
import { formatPaise } from "@/lib/money";

const PHASES = [
  { n: 0, name: "Environment & skeleton", done: true },
  { n: 1, name: "Database schema & RLS", done: false },
  { n: 2, name: "Auth & user management", done: false },
  { n: 3, name: "Masters (product, customer, supplier)", done: false },
  { n: 4, name: "Incoming", done: false },
  { n: 5, name: "Outgoing", done: false },
  { n: 6, name: "Payments & allocation", done: false },
  { n: 7, name: "Returns", done: false },
  { n: 8, name: "Expenses & cash", done: false },
  { n: 9, name: "Reports & product ledger", done: false },
  { n: 10, name: "Dashboard & analytics", done: false },
  { n: 11, name: "Notifications", done: false },
  { n: 12, name: "Hardening & go-live", done: false },
];

// Proof that the composite-name rule works, using your own example.
const SAMPLES = [
  {
    category: "Door Stopper",
    code: "DS101",
    name: "Single Door Stopper",
    size: "-",
    thickness: "12",
    specialFeature: "Square",
    finish: "-",
    colour: "SS",
    material: "SS",
  },
  {
    category: "Door Stopper",
    code: "DS210",
    name: "Double Door Stopper",
    size: "-",
    thickness: "12",
    specialFeature: "Round",
    finish: "-",
    colour: "Antique",
    material: "SS304",
  },
  {
    category: "Hinges",
    code: "H501",
    name: "Model 501",
    size: '6"',
    thickness: "2",
    specialFeature: "Laser",
    finish: "-",
    colour: "SS",
    material: "SS",
  },
];

export default function Home() {
  const fy = currentFY();

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Dashboard</h1>
        <p className="mt-0.5 text-[13px] text-ink-muted">
          Financial year {fy.label} · {fy.start} to {fy.end} · stock is continuous and not reset at
          year end
        </p>
      </div>

      {/* KPI placeholders */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ["Sales this FY", formatPaise(0)],
          ["Outstanding due", formatPaise(0)],
          ["Cash in hand", formatPaise(0)],
          ["Low stock items", "0"],
        ].map(([label, value]) => (
          <div
            key={label}
            className="rounded-lg border border-border bg-surface p-3.5"
          >
            <div className="text-[11px] font-medium uppercase tracking-wide text-ink-subtle">
              {label}
            </div>
            <div className="tabular mt-1 text-lg font-semibold">{value}</div>
            <div className="mt-0.5 text-[10px] text-ink-subtle">awaiting Phase 10</div>
          </div>
        ))}
      </div>

      {/* Product-name rule proof */}
      <section className="rounded-lg border border-border bg-surface">
        <div className="border-b border-border px-4 py-3">
          <h2 className="text-[13px] font-semibold">Composite product name — rule check</h2>
          <p className="mt-0.5 text-[12px] text-ink-muted">
            Order: name → size → thickness → special feature → finish → colour → material → code.
            Blanks skipped; colour/material of “SS” hidden as default.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-[12px]">
            <thead>
              <tr className="border-b border-border text-left text-ink-subtle">
                <th className="px-4 py-2 font-medium">Category</th>
                <th className="px-4 py-2 font-medium">Raw fields</th>
                <th className="px-4 py-2 font-medium">Display name</th>
              </tr>
            </thead>
            <tbody>
              {SAMPLES.map((s) => (
                <tr key={s.code} className="border-b border-border last:border-0">
                  <td className="whitespace-nowrap px-4 py-2 text-ink-muted">
                    {s.category}
                  </td>
                  <td className="px-4 py-2 font-mono text-[11px] text-ink-subtle">
                    {[s.name, s.size, s.thickness, s.specialFeature, s.finish, s.colour, s.material, s.code].join(" | ")}
                  </td>
                  <td className="px-4 py-2 font-medium">{buildProductName(s)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Roadmap */}
      <section className="rounded-lg border border-border bg-surface">
        <div className="border-b border-border px-4 py-3">
          <h2 className="text-[13px] font-semibold">Build roadmap</h2>
        </div>
        <ul className="divide-y divide-border">
          {PHASES.map((p) => (
            <li key={p.n} className="flex items-center gap-3 px-4 py-2 text-[13px]">
              <span
                className={[
                  "flex h-5 w-7 shrink-0 items-center justify-center rounded text-[10px] font-semibold",
                  p.done
                    ? "bg-pos-soft text-pos"
                    : "bg-bg text-ink-subtle",
                ].join(" ")}
              >
                P{p.n}
              </span>
              <span className={p.done ? "font-medium" : "text-ink-muted"}>{p.name}</span>
              {p.done && (
                <span className="ml-auto text-[11px] font-medium text-pos">complete</span>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
