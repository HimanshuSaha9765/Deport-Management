import { NextResponse } from "next/server";
import { db } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/auth";
import { todayIST, stampIST } from "@/lib/date";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * A complete, restorable copy of the database as one JSON file.
 *
 * This is NOT the year-end XLSX export. That one is for reading in Excel and
 * deliberately flattens and pre-computes things. This one is for putting data
 * BACK: every table, every column, raw values, nothing derived, nothing
 * reformatted. Twenty years of records on a free tier with thin built-in
 * backups is a real risk, and the cheapest insurance is a file the owner
 * keeps himself.
 *
 * Deliberately a download rather than an automatic upload anywhere: there is
 * no second service to pay for, no credentials to leak, and the owner can see
 * the file exists. The discipline required is "click this once a week".
 */

/**
 * Order matters on restore: parents before children, so foreign keys resolve.
 * Grouped the way the schema was built.
 */
const TABLES = [
  // settings and structure
  "settings",
  "depots",
  "app_users",
  "user_depots",
  "financial_years",
  // masters
  "categories",
  "products",
  "product_packings",
  "product_depot_reorder",
  "customers",
  "suppliers",
  "payment_modes",
  "expense_categories",
  // transactions
  "purchase_bills",
  "purchase_lines",
  "sales_bills",
  "sales_lines",
  "sales_returns",
  "sales_return_lines",
  "return_allocations",
  "bill_adjustments",
  "bill_adjustment_lines",
  "payments",
  "payment_allocations",
  "supplier_payments",
  "supplier_payment_allocations",
  "expenses",
  "damage_entries",
  "stock_corrections",
  // derived-but-stored state
  "stock_movements",
  "product_stock",
  "customer_balances",
  "depot_cash",
  "fy_summary",
  // phase 11
  "notifications",
  "reminders",
  // request 17: the audit trail (log rows reference deleted entities, so
  // they are dumped last, after everything they could point at)
  "audit_log",
];

/** Supabase caps a single select; page through so a big table is not truncated. */
const PAGE = 1000;

async function dumpTable(name: string) {
  const rows: unknown[] = [];
  let from = 0;

  for (;;) {
    const { data, error } = await db
      .from(name)
      .select("*")
      .range(from, from + PAGE - 1);

    if (error) {
      // A table that does not exist is not fatal — an older database simply
      // has not had every migration run. Record it and carry on, because a
      // partial backup beats no backup.
      return { rows: [], skipped: error.message };
    }

    const batch = data ?? [];
    rows.push(...batch);
    if (batch.length < PAGE) break;
    from += PAGE;
  }

  return { rows, skipped: null as string | null };
}

export async function GET() {
  // Only the owner. A backup file is every customer, every price, every
  // balance in one download — the single most sensitive URL in the app.
  await requireAdmin();

  const data: Record<string, unknown[]> = {};
  const skipped: Record<string, string> = {};
  let total = 0;

  for (const table of TABLES) {
    const result = await dumpTable(table);
    if (result.skipped) {
      skipped[table] = result.skipped;
      continue;
    }
    data[table] = result.rows;
    total += result.rows.length;
  }

  const payload = {
    _meta: {
      app: "Depot Manager",
      kind: "full-backup",
      // version the shape, so a restore tool written later can tell what it
      // is looking at rather than guessing
      format: 1,
      taken_at_ist: stampIST(),
      taken_at_utc: new Date().toISOString(),
      table_order: TABLES,
      row_count: total,
      tables_skipped: skipped,
      note:
        "Raw table dump for restore. Tables are listed in dependency order: " +
        "insert them in that order and foreign keys will resolve. This is not " +
        "the Excel year-end export.",
    },
    data,
  };

  const body = JSON.stringify(payload);

  return new NextResponse(body, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="depot-backup-${todayIST()}.json"`,
      // never let a proxy or the browser hold a copy of this
      "Cache-Control": "no-store, no-cache, must-revalidate, private",
    },
  });
}
