"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { Eye, Pencil, Plus, Search, Tags, Trash2, Printer } from "lucide-react";
import {
  Banner,
  Card,
  Empty,
  Field,
  Modal,
  PageHeader,
  Pill,
  btnCls,
  btnDangerCls,
  btnGhostCls,
  inputCls,
  type ActionResult,
} from "@/components/ui";
import { CardList, Card as MCard } from "@/components/MobileCards";
import PrintHeader, { type Company } from "@/components/PrintHeader";
import { buildProductName } from "@/lib/product-name";
import { formatPaise, formatQty } from "@/lib/money";
import { BAND_STYLE } from "@/lib/qty";
import { recordSlug } from "@/lib/slug";
import { KpiRow } from "@/components/DateRange";
import {
  deleteCategoryAction,
  deleteProductAction,
  saveCategoryAction,
  saveProductAction,
  setProductActiveAction,
} from "./actions";

export type Product = {
  id: number;
  categoryId: number;
  code: string | null;
  name: string;
  size: string | null;
  thickness: string | null;
  specialFeature: string | null;
  finish: string | null;
  colour: string | null;
  material: string | null;
  reorderLow: number | null;
  reorderEnough: number | null;
  reorderGood: number | null;
  isActive: boolean;
  packings: number[];
  stock: number;
  band: "low" | "enough" | "good" | "bulk" | null;
  stockedHere: boolean;
  avgBuy: number | null;
  avgSell: number | null;
};

type Category = { id: number; name: string };

/** Active only / everything / only the ones switched off. */
type Status = "active" | "all" | "inactive";

export default function ProductsClient({
  role,
  products,
  categories,
  depotName,
  fyLabel,
  asOf,
  company,
  stockValue,
}: {
  role: "admin" | "manager";
  products: Product[];
  categories: Category[];
  depotName: string;
  fyLabel: string;
  asOf: string;
  company: Company;
  stockValue: number;
}) {
  const isAdmin = role === "admin";
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState<Product | "new" | null>(null);
  const [showCats, setShowCats] = useState(false);
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState("");
  // Replaces the old "Show inactive" tick. A tick that adds inactive products
  // to a list that ALSO filters by "stocked at this depot" looked broken: an
  // inactive product the depot never stocked stayed hidden no matter what.
  // Three explicit states cannot be mistaken for anything.
  const [status, setStatus] = useState<Status>("active");
  const [onlyStockedHere, setOnlyStockedHere] = useState(true);
  const [bandFilter, setBandFilter] = useState("");

  const run = (fn: (fd: FormData) => Promise<ActionResult>) => (fd: FormData) =>
    start(async () => {
      const r = await fn(fd);
      setResult(r);
      if (r.ok) {
        setEditing(null);
      }
    });

  const catName = useMemo(
    () => Object.fromEntries(categories.map((c) => [c.id, c.name])),
    [categories],
  );

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products
      .filter((p) => (status === "all" ? true : status === "inactive" ? !p.isActive : p.isActive))
      .filter((p) => (catFilter ? String(p.categoryId) === catFilter : true))
      .filter((p) => (onlyStockedHere ? p.stockedHere : true))
      .filter((p) => (bandFilter ? p.band === bandFilter : true))
      .filter((p) =>
        q
          ? `${catName[p.categoryId] ?? ""} ${buildProductName(toAttrs(p))}`.toLowerCase().includes(q)
          : true,
      )
      // default order: category, then product name, both alphabetical —
      // the way a paper catalogue is read
      .sort(
        (a, b) =>
          (catName[a.categoryId] ?? "").localeCompare(catName[b.categoryId] ?? "") ||
          buildProductName(toAttrs(a)).localeCompare(buildProductName(toAttrs(b))),
      );
  }, [products, search, catFilter, status, onlyStockedHere, bandFilter, catName]);

  const stockedCount = products.filter((p) => p.stockedHere).length;
  const lowItems = products.filter((p) => p.band === "low");
  const lowCount = lowItems.length;
  const lowPieces = lowItems.reduce((s2, p) => s2 + p.stock, 0);

  /* print totals describe exactly the rows being printed */
  const printPieces = rows.reduce((s2, p) => s2 + (p.stockedHere ? p.stock : 0), 0);
  const printValue = rows.reduce(
    (s2, p) => s2 + (p.stockedHere ? p.stock * (p.avgBuy ?? 0) : 0),
    0,
  );

  const statusLabel =
    status === "active" ? "Active only" : status === "inactive" ? "Inactive only" : "Active + inactive";
  const filterDesc = [
    statusLabel,
    catFilter ? (catName[Number(catFilter)] ?? "category") : null,
    bandFilter ? `${bandFilter} stock` : null,
    onlyStockedHere ? "stocked at this depot" : "all depots' movement history",
    search.trim() ? `search “${search.trim()}”` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="space-y-4">
      <PageHeader
        title="Products"
        subtitle={`${depotName} · ${rows.length} of ${products.length} products · stock and levels are for this depot only`}
      >
        <button onClick={() => setShowCats(true)} className={btnGhostCls}>
          <span className="inline-flex items-center gap-1.5">
            <Tags size={13} /> Categories
          </span>
        </button>
        <button onClick={() => window.print()} className={btnGhostCls}>
          <span className="inline-flex items-center gap-1.5">
            <Printer size={13} /> Save as PDF
          </span>
        </button>
        <button onClick={() => setEditing("new")} className={btnCls}>
          <span className="inline-flex items-center gap-1.5">
            <Plus size={14} /> New product
          </span>
        </button>
      </PageHeader>

      {result && <Banner result={result} onClose={() => setResult(null)} />}

      <KpiRow
        items={[
          { label: "Products stocked here", value: String(stockedCount) },
          { label: "Current stock value", value: formatPaise(stockValue) },
          {
            label: "Low stock items",
            value: String(lowCount),
            tone: lowCount > 0 ? "text-neg" : "",
          },
          { label: "Low stock pieces", value: String(lowPieces) },
        ]}
      />

      {/* filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-subtle" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, size, code…"
            className={inputCls + " pl-8"}
          />
        </div>
        <select
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          className={inputCls + " w-auto"}
        >
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          value={bandFilter}
          onChange={(e) => setBandFilter(e.target.value)}
          className={inputCls + " w-auto"}
        >
          <option value="">All levels</option>
          <option value="low">Low</option>
          <option value="enough">Enough</option>
          <option value="good">Good</option>
          <option value="bulk">Bulk</option>
        </select>
        <label className="flex items-center gap-1.5 text-[12px] text-ink-muted">
          <input
            type="checkbox"
            checked={onlyStockedHere}
            onChange={(e) => setOnlyStockedHere(e.target.checked)}
          />
          Stocked at this depot
        </label>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as Status)}
          className={inputCls + " w-auto"}
          title="Active only hides products switched off; Inactive only shows just those"
        >
          <option value="active">Active only</option>
          <option value="all">Active + inactive</option>
          <option value="inactive">Inactive only</option>
        </select>
      </div>

      <div className="hidden overflow-x-auto rounded-lg border border-border bg-surface md:block">
        <table className="w-full min-w-[860px] text-[13px]">
          <thead>
            <tr className="border-b border-border text-left text-[11px] uppercase tracking-wide text-ink-subtle">
              <th className="px-3 py-2 font-medium">Category</th>
              <th className="px-3 py-2 font-medium">Product</th>
              <th className="px-3 py-2 font-medium">Packing</th>
              <th className="px-3 py-2 text-right font-medium">Stock</th>
              <th className="px-3 py-2 font-medium">Level</th>
              <th className="px-3 py-2 text-right font-medium">Avg buy</th>
              <th className="px-3 py-2 text-right font-medium">Avg sell</th>
              <th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => {
              const band = p.band;
              return (
                <tr key={p.id} className="border-b border-border last:border-0 hover:bg-bg/60">
                  <td className="px-3 py-2 text-ink-muted">{catName[p.categoryId]}</td>
                  <td className="px-3 py-2">
                    <span className="font-medium">{buildProductName(toAttrs(p))}</span>
                    {!p.isActive && (
                      <span className="ml-2">
                        <Pill tone="muted">inactive</Pill>
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-ink-muted">
                    {p.packings.length ? p.packings.map((n) => `${n}/box`).join(", ") : "—"}
                  </td>
                  <td className="tabular px-3 py-2 text-right">
                    {p.stockedHere ? formatQty(p.stock) : <span className="text-ink-subtle">—</span>}
                  </td>
                  <td className="px-3 py-2">
                    {!p.stockedHere ? (
                      // never handled at this depot, so it has no level here
                      // and is deliberately kept out of low-stock alerts
                      <span className="text-[11px] text-ink-subtle">not stocked here</span>
                    ) : band ? (
                      <span
                        className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${BAND_STYLE[band].className}`}
                      >
                        {BAND_STYLE[band].label}
                      </span>
                    ) : (
                      <span className="text-[11px] text-ink-subtle">levels not set</span>
                    )}
                  </td>
                  <td className="tabular px-3 py-2 text-right text-ink-muted">
                    {p.avgBuy ? formatPaise(p.avgBuy) : "—"}
                  </td>
                  <td className="tabular px-3 py-2 text-right text-ink-muted">
                    {p.avgSell ? formatPaise(p.avgSell) : "—"}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex justify-end gap-1.5">
                      <Link
                        href={`/products/${recordSlug(p.id, p.name)}`}
                        className={btnGhostCls}
                        title="Movement record for this year"
                      >
                        <Eye size={13} />
                      </Link>
                      {isAdmin && (
                        <>
                          <button onClick={() => setEditing(p)} className={btnGhostCls} title="Edit">
                            <Pencil size={13} />
                          </button>
                          <form action={run(setProductActiveAction)}>
                            <input type="hidden" name="id" value={p.id} />
                            <input type="hidden" name="active" value={String(!p.isActive)} />
                            <button className={btnGhostCls} disabled={pending}>
                              {p.isActive ? "Disable" : "Enable"}
                            </button>
                          </form>
                          <form
                            action={run(deleteProductAction)}
                            onSubmit={(e) => {
                              if (!confirm("Delete this product permanently?")) e.preventDefault();
                            }}
                          >
                            <input type="hidden" name="id" value={p.id} />
                            <button className={btnDangerCls} disabled={pending} title="Delete">
                              <Trash2 size={13} />
                            </button>
                          </form>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length === 0 && <Empty text="No products match." />}
      </div>
      <CardList>

            {rows.length === 0 ? (
              <Empty text="No products match." />
            ) : (
              <>
                {rows.map((p) => {
                  const band = p.band;
                  return (
                    <MCard
                      key={p.id}
                      title={
                        <>
                          {buildProductName(toAttrs(p))}
                          {!p.isActive && <Pill tone="muted">inactive</Pill>}
                        </>
                      }
                      subtitle={catName[p.categoryId]}
                      right={p.stockedHere ? formatQty(p.stock) : "—"}
                      rightSub={
                        !p.stockedHere ? (
                          "not stocked here"
                        ) : band ? (
                          <span
                            className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${BAND_STYLE[band].className}`}
                          >
                            {BAND_STYLE[band].label}
                          </span>
                        ) : null
                      }
                      lines={
                        <>
                          <span>
                            {p.packings.length ? p.packings.map((n: number) => `${n}/box`).join(", ") : "—"}
                          </span>
                          <span>avg buy {p.avgBuy ? formatPaise(p.avgBuy) : "—"}</span>
                          <span>avg sell {p.avgSell ? formatPaise(p.avgSell) : "—"}</span>
                        </>
                      }
                      actions={
                        <>
                          <Link href={`/products/${recordSlug(p.id, p.name)}`} className={btnGhostCls} title="Movement record for this year">
                            <Eye size={13} />
                          </Link>
                          {isAdmin && (
                            <div className="ml-auto flex items-center gap-1.5">
                              <button onClick={() => setEditing(p)} className={btnGhostCls} title="Edit">
                                <Pencil size={13} />
                              </button>
                              <form action={run(setProductActiveAction)}>
                                <input type="hidden" name="id" value={p.id} />
                                <input type="hidden" name="active" value={String(!p.isActive)} />
                                <button className={btnGhostCls} disabled={pending}>
                                  {p.isActive ? "Disable" : "Enable"}
                                </button>
                              </form>
                              <form
                                action={run(deleteProductAction)}
                                onSubmit={(e) => {
                                  if (!confirm("Delete this product permanently?")) e.preventDefault();
                                }}
                              >
                                <input type="hidden" name="id" value={p.id} />
                                <button className={btnDangerCls} disabled={pending} title="Delete">
                                  <Trash2 size={13} />
                                </button>
                              </form>
                            </div>
                          )}
                        </>
                      }
                    />
                  );
                })}
              </>
            )}
      </CardList>

      {editing && (
        <ProductForm
          product={editing === "new" ? null : editing}
          categories={categories}
          onClose={() => setEditing(null)}
          onSubmit={run(saveProductAction)}
          pending={pending}
        />
      )}

      {showCats && (
        <CategoryManager
          categories={categories}
          isAdmin={isAdmin}
          onClose={() => setShowCats(false)}
          onSave={run(saveCategoryAction)}
          onDelete={run(deleteCategoryAction)}
          pending={pending}
        />
      )}

      {/* ── PDF, exactly as filtered ─────────────────────────────────── */}
      <div className="print-area hidden">
        <PrintHeader company={company} />
        <div className="mb-2 flex justify-between border-y border-black py-1.5 text-[12px]">
          <div>
            <strong>Products</strong> · {depotName} · FY {fyLabel} · stock as at {asOf}
          </div>
          <div>{filterDesc}</div>
        </div>
        <table className="w-full border-collapse text-[11px]">
          <thead>
            <tr>
              {["Sr", "Product", "Category", "Packing", "Stock", "Level", "Avg buy", "Avg sell"].map(
                (h) => (
                  <th key={h} className="border border-black px-1.5 py-1 text-left font-semibold">
                    {h}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((p, i) => (
              <tr key={`pp${p.id}`}>
                <td className="border border-black px-1.5 py-1 text-right">{i + 1}</td>
                <td className="border border-black px-1.5 py-1">
                  {buildProductName(toAttrs(p))}
                  {!p.isActive ? " (inactive)" : ""}
                </td>
                <td className="border border-black px-1.5 py-1">{catName[p.categoryId]}</td>
                <td className="border border-black px-1.5 py-1">
                  {p.packings.length ? p.packings.map((n) => `${n}/box`).join(", ") : "—"}
                </td>
                <td className="border border-black px-1.5 py-1 text-right">
                  {p.stockedHere ? formatQty(p.stock) : "—"}
                </td>
                <td className="border border-black px-1.5 py-1">
                  {!p.stockedHere
                    ? "not stocked here"
                    : p.band
                      ? BAND_STYLE[p.band].label
                      : "levels not set"}
                </td>
                <td className="border border-black px-1.5 py-1 text-right">
                  {p.avgBuy ? formatPaise(p.avgBuy) : "—"}
                </td>
                <td className="border border-black px-1.5 py-1 text-right">
                  {p.avgSell ? formatPaise(p.avgSell) : "—"}
                </td>
              </tr>
            ))}
            <tr>
              <td
                colSpan={4}
                className="border border-black px-1.5 py-1 text-right font-bold"
              >
                Total — {rows.length} product{rows.length === 1 ? "" : "s"}
              </td>
              <td className="border border-black px-1.5 py-1 text-right font-bold">
                {formatQty(printPieces)}
              </td>
              <td className="border border-black px-1.5 py-1" />
              <td className="border border-black px-1.5 py-1 text-right font-bold">
                {formatPaise(printValue)}
              </td>
              <td className="border border-black px-1.5 py-1" />
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

function toAttrs(p: Product) {
  return {
    name: p.name,
    size: p.size,
    thickness: p.thickness,
    specialFeature: p.specialFeature,
    finish: p.finish,
    colour: p.colour,
    material: p.material,
    code: p.code,
  };
}

/* ───────────────────── product form ───────────────────── */

function ProductForm({
  product,
  categories,
  onClose,
  onSubmit,
  pending,
}: {
  product: Product | null;
  categories: Category[];
  onClose: () => void;
  onSubmit: (fd: FormData) => void;
  pending: boolean;
}) {
  const [preview, setPreview] = useState(() =>
    product ? buildProductName(toAttrs(product)) : "",
  );

  // live preview of the composite name as you type
  function refresh(form: HTMLFormElement) {
    const fd = new FormData(form);
    const g = (k: string) => String(fd.get(k) ?? "");
    setPreview(
      buildProductName({
        name: g("name"),
        size: g("size"),
        thickness: g("thickness"),
        specialFeature: g("special_feature"),
        finish: g("finish"),
        colour: g("colour"),
        material: g("material"),
        code: g("code"),
      }),
    );
  }

  return (
    <Modal title={product ? "Edit product" : "New product"} onClose={onClose} wide>
      <form
        action={onSubmit}
        onInput={(e) => refresh(e.currentTarget)}
        className="space-y-4"
      >
        <input type="hidden" name="id" value={product?.id ?? ""} />

        <div className="rounded-md border border-border bg-bg px-3 py-2">
          <div className="text-[10px] font-medium uppercase tracking-wide text-ink-subtle">
            Will appear as
          </div>
          <div className="mt-0.5 text-[14px] font-medium">
            {preview || <span className="text-ink-subtle">start typing…</span>}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Category *">
            <select
              name="category_id"
              required
              defaultValue={product?.categoryId ?? ""}
              className={inputCls}
            >
              <option value="">Choose…</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Product name *">
            <input name="name" required defaultValue={product?.name ?? ""} className={inputCls} />
          </Field>
          <Field label="Code" hint="unique within the category">
            <input name="code" defaultValue={product?.code ?? ""} className={inputCls} />
          </Field>

          <Field label="Size">
            <input name="size" defaultValue={product?.size ?? ""} className={inputCls} />
          </Field>
          <Field label="Thickness" hint="a bare number gets mm added">
            <input name="thickness" defaultValue={product?.thickness ?? ""} className={inputCls} />
          </Field>
          <Field label="Special feature">
            <input
              name="special_feature"
              defaultValue={product?.specialFeature ?? ""}
              className={inputCls}
            />
          </Field>

          <Field label="Finish">
            <input name="finish" defaultValue={product?.finish ?? ""} className={inputCls} />
          </Field>
          <Field label="Colour" hint="SS is treated as default and hidden">
            <input name="colour" defaultValue={product?.colour ?? ""} className={inputCls} />
          </Field>
          <Field label="Material" hint="SS is treated as default and hidden">
            <input name="material" defaultValue={product?.material ?? ""} className={inputCls} />
          </Field>
        </div>

        <Field
          label="Box packings *"
          hint="pieces per box. Two packings? Separate with a semicolon, e.g. 20;10"
        >
          <input
            name="packings"
            required
            defaultValue={product?.packings.join(";") ?? ""}
            placeholder="20;10"
            className={inputCls}
          />
        </Field>

        <div>
          <div className="mb-1 text-[11px] font-medium text-ink-muted">
            Reorder levels in pieces — Low &lt; Enough &lt; Good &lt; Bulk (optional)
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Low up to">
              <input
                name="reorder_low"
                type="number"
                min={0}
                defaultValue={product?.reorderLow ?? ""}
                className={inputCls}
              />
            </Field>
            <Field label="Enough up to">
              <input
                name="reorder_enough"
                type="number"
                min={0}
                defaultValue={product?.reorderEnough ?? ""}
                className={inputCls}
              />
            </Field>
            <Field label="Good up to" hint="anything above this is Bulk">
              <input
                name="reorder_good"
                type="number"
                min={0}
                defaultValue={product?.reorderGood ?? ""}
                className={inputCls}
              />
            </Field>
          </div>
        </div>

        <div className="flex gap-2 border-t border-border pt-3">
          <button className={btnCls} disabled={pending}>
            {product ? "Save changes" : "Create product"}
          </button>
          <button type="button" onClick={onClose} className={btnGhostCls}>
            Cancel
          </button>
        </div>
      </form>
    </Modal>
  );
}

/* ───────────────────── categories ───────────────────── */

function CategoryManager({
  categories,
  isAdmin,
  onClose,
  onSave,
  onDelete,
  pending,
}: {
  categories: Category[];
  isAdmin: boolean;
  onClose: () => void;
  onSave: (fd: FormData) => void;
  onDelete: (fd: FormData) => void;
  pending: boolean;
}) {
  return (
    <Modal title="Categories" onClose={onClose}>
      <div className="space-y-3">
        <ul className="divide-y divide-border rounded-md border border-border">
          {categories.map((c) => (
            <li key={c.id} className="flex items-center gap-2 px-3 py-2">
              {isAdmin ? (
                <form action={onSave} className="flex flex-1 items-center gap-2">
                  <input type="hidden" name="id" value={c.id} />
                  <input name="name" defaultValue={c.name} className={inputCls} />
                  <button className={btnGhostCls} disabled={pending}>
                    Save
                  </button>
                </form>
              ) : (
                <span className="flex-1 text-[13px]">{c.name}</span>
              )}
              {isAdmin && (
                <form
                  action={onDelete}
                  onSubmit={(e) => {
                    if (!confirm(`Delete category "${c.name}"?`)) e.preventDefault();
                  }}
                >
                  <input type="hidden" name="id" value={c.id} />
                  <button className={btnDangerCls} disabled={pending}>
                    <Trash2 size={13} />
                  </button>
                </form>
              )}
            </li>
          ))}
          {categories.length === 0 && <li className="px-3 py-3 text-[13px] text-ink-subtle">None yet.</li>}
        </ul>

        <form action={onSave} className="flex items-center gap-2 border-t border-border pt-3">
          <input type="hidden" name="id" value="" />
          <input name="name" required placeholder="New category name" className={inputCls} />
          <button className={btnCls} disabled={pending}>
            Add
          </button>
        </form>
      </div>
    </Modal>
  );
}
