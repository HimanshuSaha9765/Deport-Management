import { NextRequest } from "next/server";
import ExcelJS from "exceljs";
import { db } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/auth";
import { getScope } from "@/lib/scope";
import { makeFY } from "@/lib/fy";
import { todayIST } from "@/lib/date";

export const dynamic = "force-dynamic";
// the workbook is streamed, so it must never be collected as a static route
export const runtime = "nodejs";

/**
 * Full financial-year export.
 *
 * The point of this file is that EVERY calculated column is written out —
 * running stock after each movement, what was outstanding straight after each
 * payment, the net of a bill after returns, days taken to clear, supplier lead
 * days, margin. Filtering the sheets in Excel then answers any question on its
 * own, without needing the app or a formula.
 *
 * Nothing is deleted. This is a copy, not a purge.
 */

type Row = Record<string, unknown>;

const money = (p: unknown) => Number(p ?? 0) / 100;

function sheet(
  wb: ExcelJS.Workbook,
  name: string,
  columns: { header: string; key: string; width?: number }[],
  rows: Row[],
) {
  const ws = wb.addWorksheet(name, {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  ws.columns = columns.map((c) => ({
    header: c.header,
    key: c.key,
    width: c.width ?? Math.max(12, c.header.length + 2),
  }));
  ws.getRow(1).font = { bold: true };
  ws.getRow(1).fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FFEFEFEF" },
  };
  rows.forEach((r) => ws.addRow(r));
  if (rows.length > 0) {
    ws.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: columns.length },
    };
  }
  return ws;
}

export async function GET(req: NextRequest) {
  const user = await requireAdmin();
  const scope = await getScope(user);

  const url = new URL(req.url);
  const fyStart = Number(url.searchParams.get("fy") ?? scope.fy);
  const fy = makeFY(fyStart);
  const from = fy.start;
  const to = fy.end;
  const depot = scope.depotId;

  const { data: depotRow } = await db
    .from("depots")
    .select("name, company_name, address")
    .eq("id", depot)
    .single();

  const grab = async (
    table: string,
    select = "*",
    dateCol?: string,
    order?: string,
  ): Promise<Row[]> => {
    let q = db.from(table).select(select).eq("depot_id", depot);
    if (dateCol) q = q.gte(dateCol, from).lte(dateCol, to);
    if (order) q = q.order(order, { ascending: true });
    const { data, error } = await q;
    if (error) throw new Error(`${table}: ${error.message}`);
    return (data ?? []) as unknown as Row[];
  };

  const wb = new ExcelJS.Workbook();
  wb.creator = (depotRow?.company_name as string) || "Depot";
  wb.created = new Date();

  // ── 1. Summary ───────────────────────────────────────────────────────────
  const { data: dash } = await db.rpc("fn_dashboard", {
    p_depot: depot,
    p_from: from,
    p_to: to,
  });
  const k = ((dash as Row[] | null) ?? [])[0] ?? {};

  sheet(
    wb,
    "Summary",
    [
      { header: "Figure", key: "k", width: 34 },
      { header: "Value", key: "v", width: 20 },
    ],
    [
      { k: "Company", v: (depotRow?.company_name as string) || "" },
      { k: "Address", v: (depotRow?.address as string) || "" },
      { k: "Depot", v: scope.depotName },
      { k: "Financial year", v: fy.label },
      { k: "From", v: from },
      { k: "To", v: to },
      { k: "Exported on", v: todayIST() },
      { k: "", v: "" },
      { k: "Discounts in year", v: money(k.discounts_paise) },
      { k: "Net sales (gross − returns − adjustments − discounts)", v: money(k.sales_paise) },
      { k: "Returns in year", v: money(k.return_paise) },
      { k: "Bills raised", v: Number(k.bills ?? 0) },
      { k: "Received", v: money(k.receipts_paise) },
      { k: "Spent", v: money(k.expense_paise) },
      { k: "Money in hand", v: money(k.money_in_hand_paise) },
      { k: "Outstanding (all years)", v: money(k.outstanding_paise) },
      { k: "Overdue (all years)", v: money(k.overdue_paise) },
      { k: "Overdue bills", v: Number(k.overdue_bills ?? 0) },
      { k: "Customer advances held", v: money(k.advance_paise) },
      { k: "Stock pieces", v: Number(k.stock_pieces ?? 0) },
      { k: "Stock value at cost", v: money(k.stock_value_paise) },
    ],
  );

  // ── 2. Sales bills ───────────────────────────────────────────────────────
  const { data: bills } = await db
    .from("v_sales_bill_list")
    .select("*")
    .eq("depot_id", depot)
    .gte("bill_date", from)
    .lte("bill_date", to)
    .order("bill_date", { ascending: true });

  const { data: customers } = await db
    .from("customers")
    .select("id, name, phone")
    .eq("depot_id", depot);
  const custName = new Map((customers ?? []).map((c) => [c.id as number, c.name as string]));

  sheet(
    wb,
    "Sales Bills",
    [
      { header: "Bill no", key: "no" },
      { header: "Date", key: "date" },
      { header: "Customer", key: "cust", width: 26 },
      { header: "Gross", key: "gross" },
      { header: "Returns", key: "ret" },
      { header: "Adjustments", key: "adj" },
      { header: "Net after returns", key: "net" },
      { header: "Paid", key: "paid" },
      { header: "Return credit", key: "credit" },
      { header: "Round-off", key: "ro" },
      { header: "Due", key: "due" },
      { header: "Credit days", key: "cd" },
      { header: "Due on", key: "dueon" },
      { header: "Status", key: "st" },
      { header: "Settled on", key: "set" },
      { header: "Days to clear", key: "dtc" },
      { header: "Age in days", key: "age" },
    ],
    (bills ?? []).map((b) => ({
      no: b.bill_no,
      date: b.bill_date,
      cust: custName.get(b.customer_id as number) ?? "",
      gross: money(b.gross_paise),
      ret: money(b.return_paise),
      adj: money(b.adjust_paise),
      net: money(b.net_paise),
      paid: money(b.paid_paise),
      credit: money(b.credit_paise),
      ro: money(b.roundoff_paise),
      due: money(b.due_paise),
      cd: b.credit_days,
      dueon: b.due_on,
      st: b.status,
      set: b.settled_on,
      dtc: b.days_to_clear,
      age: b.age_days,
    })),
  );

  // Supabase caps any single query at 1000 rows — a growing year crossed
  // that and the export silently lost the newest bills' lines. Chunked.
  async function fetchInChunks(
    table: string,
    columns: string,
    column: string,
    ids: number[],
  ): Promise<Record<string, unknown>[]> {
    const out: Record<string, unknown>[] = [];
    for (let i = 0; i < ids.length; i += 200) {
      const { data, error } = await db
        .from(table)
        .select(columns)
        .in(column, ids.slice(i, i + 200));
      if (error) throw new Error(error.message);
      out.push(...((data ?? []) as unknown as Record<string, unknown>[]));
    }
    return out;
  }

  // ── 3. Sales lines ───────────────────────────────────────────────────────
  const billIds = (bills ?? []).map((b) => b.id as number);
  const sLines = billIds.length
    ? await fetchInChunks(
        "sales_lines",
        "id, bill_id, product_id, boxes, pieces_per_box, loose_pieces, cartons, total_pieces, rate_paise, amount_paise",
        "bill_id",
        billIds,
      )
    : [];

  const { data: prods } = await db.from("products").select("id, code, name, category_id");
  const { data: cats } = await db.from("categories").select("id, name");
  const catName = new Map((cats ?? []).map((c) => [c.id as number, c.name as string]));
  const prodName = new Map((prods ?? []).map((p) => [p.id as number, p.name as string]));
  const prodCat = new Map(
    (prods ?? []).map((p) => [p.id as number, catName.get(p.category_id as number) ?? ""]),
  );
  const billNo = new Map((bills ?? []).map((b) => [b.id as number, b.bill_no as string]));
  const billDate = new Map((bills ?? []).map((b) => [b.id as number, b.bill_date as string]));
  const billCust = new Map(
    (bills ?? []).map((b) => [b.id as number, custName.get(b.customer_id as number) ?? ""]),
  );

  const lineCols = [
    { header: "Bill no", key: "no" },
    { header: "Date", key: "date" },
    { header: "Party", key: "party", width: 26 },
    { header: "Category", key: "cat", width: 18 },
    { header: "Product", key: "prod", width: 30 },
    { header: "Boxes", key: "boxes" },
    { header: "Pcs per box", key: "ppb" },
    { header: "Cartons", key: "cart" },
    { header: "Loose", key: "loose" },
    { header: "Total pieces", key: "pcs" },
    { header: "Rate", key: "rate" },
    { header: "Amount", key: "amt" },
  ];

  sheet(
    wb,
    "Sales Lines",
    lineCols,
    (sLines ?? []).map((l) => ({
      no: billNo.get(l.bill_id as number) ?? "",
      date: billDate.get(l.bill_id as number) ?? "",
      party: billCust.get(l.bill_id as number) ?? "",
      cat: prodCat.get(l.product_id as number) ?? "",
      prod: prodName.get(l.product_id as number) ?? "",
      boxes: l.boxes,
      ppb: l.pieces_per_box,
      cart: l.cartons,
      loose: l.loose_pieces,
      pcs: l.total_pieces,
      rate: money(l.rate_paise),
      amt: money(l.amount_paise),
    })),
  );

  // ── 4/5. Purchase bills and lines ────────────────────────────────────────
  const pBills = await grab(
    "purchase_bills",
    "id, supplier_id, supplier_bill_no, dispatch_date, arrival_date, total_paise, note",
    "arrival_date",
    "arrival_date",
  );
  const { data: sups } = await db.from("suppliers").select("id, name, kind").eq("depot_id", depot);
  const supName = new Map((sups ?? []).map((x) => [x.id as number, x.name as string]));

  sheet(
    wb,
    "Purchase Bills",
    [
      { header: "Supplier bill no", key: "no" },
      { header: "Supplier", key: "sup", width: 26 },
      { header: "Dispatch date", key: "disp" },
      { header: "Arrival date", key: "arr" },
      { header: "Lead days", key: "lead" },
      { header: "Total", key: "tot" },
      { header: "Note", key: "note", width: 30 },
    ],
    pBills.map((b) => ({
      no: b.supplier_bill_no,
      sup: supName.get(b.supplier_id as number) ?? "",
      disp: b.dispatch_date,
      arr: b.arrival_date,
      lead:
        b.dispatch_date && b.arrival_date
          ? Math.round(
              (new Date(b.arrival_date as string).getTime() -
                new Date(b.dispatch_date as string).getTime()) /
                86_400_000,
            )
          : null,
      tot: money(b.total_paise),
      note: b.note,
    })),
  );

  const pIds = pBills.map((b) => b.id as number);
  const pLines = pIds.length
    ? await fetchInChunks(
        "purchase_lines",
        "bill_id, product_id, boxes, pieces_per_box, loose_pieces, cartons, total_pieces, rate_paise, amount_paise",
        "bill_id",
        pIds,
      )
    : [];

  const pNo = new Map(pBills.map((b) => [b.id as number, b.supplier_bill_no as string]));
  const pDate = new Map(pBills.map((b) => [b.id as number, b.arrival_date as string]));
  const pSup = new Map(
    pBills.map((b) => [b.id as number, supName.get(b.supplier_id as number) ?? ""]),
  );

  sheet(
    wb,
    "Purchase Lines",
    lineCols,
    (pLines ?? []).map((l) => ({
      no: pNo.get(l.bill_id as number) ?? "",
      date: pDate.get(l.bill_id as number) ?? "",
      party: pSup.get(l.bill_id as number) ?? "",
      cat: prodCat.get(l.product_id as number) ?? "",
      prod: prodName.get(l.product_id as number) ?? "",
      boxes: l.boxes,
      ppb: l.pieces_per_box,
      cart: l.cartons,
      loose: l.loose_pieces,
      pcs: l.total_pieces,
      rate: money(l.rate_paise),
      amt: money(l.amount_paise),
    })),
  );

  // ── 6/7. Payments and allocations ────────────────────────────────────────
  const { data: pays } = await db
    .from("v_payment_list")
    .select("*")
    .eq("depot_id", depot)
    .gte("pay_date", from)
    .lte("pay_date", to)
    .order("pay_date", { ascending: true });

  const { data: running } = await db.rpc("fn_payment_running", { p_depot: depot });
  const afterPay = new Map(
    ((running as Row[] | null) ?? []).map((r) => [Number(r.payment_id), Number(r.running_paise)]),
  );

  sheet(
    wb,
    "Payments",
    [
      { header: "Date", key: "date" },
      { header: "Customer", key: "cust", width: 26 },
      { header: "Mode", key: "mode" },
      { header: "Amount received", key: "amt" },
      { header: "Round-off", key: "ro" },
      { header: "Settled value", key: "settle" },
      { header: "Advance created", key: "adv" },
      { header: "Bills touched", key: "bt" },
      { header: "Bills settled", key: "bs" },
      { header: "Outstanding right after", key: "after" },
      { header: "Note", key: "note", width: 28 },
    ],
    (pays ?? []).map((p) => ({
      date: p.pay_date,
      cust: p.customer_name,
      mode: p.mode_name,
      amt: money(p.amount_paise),
      ro: money(p.roundoff_paise),
      settle:
        money(p.amount_paise) + Math.max(0, -Number(p.roundoff_paise ?? 0)) / 100,
      adv: money(p.advance_paise),
      bt: p.bills_touched,
      bs: p.bills_settled,
      after: (afterPay.get(p.id as number) ?? 0) / 100,
      note: p.note,
    })),
  );

  const payIds = (pays ?? []).map((p) => p.id as number);
  const allocs = payIds.length
    ? await fetchInChunks(
        "payment_allocations",
        "payment_id, bill_id, amount_paise, roundoff_paise",
        "payment_id",
        payIds,
      )
    : [];
  const payDate = new Map((pays ?? []).map((p) => [p.id as number, p.pay_date as string]));
  const payCust = new Map((pays ?? []).map((p) => [p.id as number, p.customer_name as string]));

  sheet(
    wb,
    "Payment Allocations",
    [
      { header: "Payment date", key: "date" },
      { header: "Customer", key: "cust", width: 26 },
      { header: "Bill no", key: "no" },
      { header: "Bill date", key: "bdate" },
      { header: "Applied", key: "amt" },
      { header: "Round-off", key: "ro" },
    ],
    (allocs ?? []).map((a) => ({
      date: payDate.get(a.payment_id as number) ?? "",
      cust: payCust.get(a.payment_id as number) ?? "",
      no: billNo.get(a.bill_id as number) ?? "",
      bdate: billDate.get(a.bill_id as number) ?? "",
      amt: money(a.amount_paise),
      ro: money(a.roundoff_paise),
    })),
  );

  // ── 8. Returns ───────────────────────────────────────────────────────────
  const { data: rets } = await db
    .from("v_return_list")
    .select("*")
    .eq("depot_id", depot)
    .gte("return_date", from)
    .lte("return_date", to)
    .order("return_date", { ascending: true });

  sheet(
    wb,
    "Returns",
    [
      { header: "Date", key: "date" },
      { header: "Customer", key: "cust", width: 26 },
      { header: "Against bill", key: "no" },
      { header: "Bill date", key: "bdate" },
      { header: "Pieces", key: "pcs" },
      { header: "Value", key: "val" },
      { header: "Refunded in cash", key: "ref" },
      { header: "Left as credit", key: "cred" },
      { header: "Still sitting as advance", key: "adv" },
      { header: "Note", key: "note", width: 28 },
    ],
    (rets ?? []).map((r) => ({
      date: r.return_date,
      cust: r.customer_name,
      no: r.bill_no,
      bdate: r.bill_date,
      pcs: r.pieces,
      val: money(r.total_paise),
      ref: money(r.refund_paise),
      cred: money(r.credit_paise),
      adv: money(r.advance_paise),
      note: r.note,
    })),
  );

  // ── 9. Damage & loss ─────────────────────────────────────────────────────
  const { data: dmg } = await db
    .from("v_damage_list")
    .select("*")
    .eq("depot_id", depot)
    .gte("damage_date", from)
    .lte("damage_date", to)
    .order("damage_date", { ascending: true });

  sheet(
    wb,
    "Damage & Loss",
    [
      { header: "Date", key: "date" },
      { header: "Product", key: "prod", width: 30 },
      { header: "Pieces", key: "pcs" },
      { header: "Rate at cost", key: "rate" },
      { header: "Value lost", key: "val" },
      { header: "Reason", key: "why" },
      { header: "Note", key: "note", width: 28 },
    ],
    (dmg ?? []).map((d) => ({
      date: d.damage_date,
      prod: d.product_name,
      pcs: d.pieces,
      rate: money(d.rate_paise),
      val: money(d.total_paise),
      why: d.reason,
      note: d.note,
    })),
  );

  // ── 10. Stock corrections ────────────────────────────────────────────────
  const { data: corr } = await db
    .from("v_correction_list")
    .select("*")
    .eq("depot_id", depot)
    .gte("correct_date", from)
    .lte("correct_date", to)
    .order("correct_date", { ascending: true });

  sheet(
    wb,
    "Stock Corrections",
    [
      { header: "Date", key: "date" },
      { header: "Category", key: "cat", width: 18 },
      { header: "Product", key: "prod", width: 30 },
      { header: "In or out", key: "dir" },
      { header: "Pieces", key: "pcs" },
      { header: "Why", key: "note", width: 30 },
    ],
    (corr ?? []).map((c) => ({
      date: c.correct_date,
      cat: c.category_name,
      prod: c.product_name,
      dir: c.direction,
      pcs: c.pieces,
      note: c.note,
    })),
  );

  // ── 11. Expenses ─────────────────────────────────────────────────────────
  const { data: exps } = await db
    .from("v_expense_list")
    .select("*")
    .eq("depot_id", depot)
    .gte("expense_date", from)
    .lte("expense_date", to)
    .order("expense_date", { ascending: true });

  let spent = 0;
  sheet(
    wb,
    "Expenses",
    [
      { header: "Date", key: "date" },
      { header: "Category", key: "cat", width: 22 },
      { header: "Amount", key: "amt" },
      { header: "Spent to date", key: "cum" },
      { header: "Note", key: "note", width: 34 },
    ],
    (exps ?? []).map((e) => {
      spent += Number(e.amount_paise ?? 0);
      return {
        date: e.expense_date,
        cat: e.category_name,
        amt: money(e.amount_paise),
        cum: spent / 100,
        note: e.note,
      };
    }),
  );

  // ── 12. Cash book ────────────────────────────────────────────────────────
  const { data: cash } = await db.rpc("fn_cash_book", {
    p_depot: depot,
    p_from: from,
    p_to: to,
  });

  sheet(
    wb,
    "Cash Book",
    [
      { header: "Date", key: "date" },
      { header: "Kind", key: "kind" },
      { header: "Mode", key: "mode" },
      { header: "Party", key: "party", width: 26 },
      { header: "Detail", key: "detail", width: 32 },
      { header: "In", key: "in" },
      { header: "Out", key: "out" },
      { header: "Balance after", key: "bal" },
    ],
    ((cash as Row[] | null) ?? []).map((c) => ({
      date: c.entry_date,
      kind: c.kind,
      mode: c.mode,
      party: c.party,
      detail: c.detail,
      in: money(c.in_paise),
      out: money(c.out_paise),
      bal: money(c.running_paise),
    })),
  );

  // ── 13. Customer ledger ──────────────────────────────────────────────────
  const { data: balances } = await db.from("customer_balances").select("*");
  const balBy = new Map((balances ?? []).map((b) => [b.customer_id as number, b]));

  sheet(
    wb,
    "Customer Ledger",
    [
      { header: "Customer", key: "name", width: 28 },
      { header: "Phone", key: "phone" },
      { header: "Lifetime purchased (net)", key: "lp" },
      { header: "Lifetime paid", key: "pay" },
      { header: "Outstanding", key: "out" },
      { header: "Advance held", key: "adv" },
      { header: "Last bill date", key: "lbd" },
      { header: "Last bill amount", key: "lba" },
      { header: "Last payment date", key: "lpd" },
      { header: "Last payment amount", key: "lpa" },
    ],
    (customers ?? []).map((c) => {
      const b = balBy.get(c.id as number) as Row | undefined;
      return {
        name: c.name,
        phone: c.phone,
        lp: money(b?.lifetime_purchased),
        pay: money(b?.lifetime_paid),
        out: money(b?.outstanding_paise),
        adv: money(b?.advance_paise),
        lbd: b?.last_bill_date ?? "",
        lba: money(b?.last_bill_amount),
        lpd: b?.last_pay_date ?? "",
        lpa: money(b?.last_pay_amount),
      };
    }),
  );

  // ── 14. Product ledger, with running stock on every line ─────────────────
  const { data: stockRows } = await db
    .from("product_stock")
    .select("product_id, pieces")
    .eq("depot_id", depot);
  const touched = (stockRows ?? []).map((r) => r.product_id as number);

  const ledgerRows: Row[] = [];
  for (const pid of touched) {
    const { data: led } = await db.rpc("fn_product_ledger", {
      p_product: pid,
      p_depot: depot,
      p_from: from,
      p_to: to,
    });
    for (const m of (led as Row[] | null) ?? []) {
      ledgerRows.push({
        prod: prodName.get(pid) ?? "",
        cat: prodCat.get(pid) ?? "",
        date: m.move_date,
        source: m.source,
        dir: m.direction,
        party: m.party,
        no: m.bill_no,
        pcs: m.pieces,
        rate: money(m.rate_paise),
        value: (Number(m.pieces ?? 0) * Number(m.rate_paise ?? 0)) / 100,
        run: m.running_stock,
        note: m.note,
      });
    }
  }

  sheet(
    wb,
    "Product Ledger",
    [
      { header: "Product", key: "prod", width: 30 },
      { header: "Category", key: "cat", width: 18 },
      { header: "Date", key: "date" },
      { header: "Source", key: "source" },
      { header: "In or out", key: "dir" },
      { header: "Party", key: "party", width: 26 },
      { header: "Bill no", key: "no" },
      { header: "Pieces", key: "pcs" },
      { header: "Rate", key: "rate" },
      { header: "Value", key: "value" },
      { header: "Running stock", key: "run" },
      { header: "Note", key: "note", width: 28 },
    ],
    ledgerRows,
  );

  // ── 15. Stock closing, with margin ───────────────────────────────────────
  const { data: prices } = await db
    .from("v_product_prices")
    .select("product_id, avg_buy_paise, avg_sell_paise")
    .eq("depot_id", depot);
  const priceBy = new Map((prices ?? []).map((p) => [p.product_id as number, p]));

  sheet(
    wb,
    "Stock Closing",
    [
      { header: "Product", key: "prod", width: 30 },
      { header: "Category", key: "cat", width: 18 },
      { header: "Pieces", key: "pcs" },
      { header: "Avg buy", key: "buy" },
      { header: "Avg sell", key: "sell" },
      { header: "Margin per piece", key: "m" },
      { header: "Value at cost", key: "val" },
    ],
    (stockRows ?? []).map((s) => {
      const pr = priceBy.get(s.product_id as number) as Row | undefined;
      const buy = Number(pr?.avg_buy_paise ?? 0);
      const sell = Number(pr?.avg_sell_paise ?? 0);
      return {
        prod: prodName.get(s.product_id as number) ?? "",
        cat: prodCat.get(s.product_id as number) ?? "",
        pcs: s.pieces,
        buy: buy / 100,
        sell: sell / 100,
        m: (sell - buy) / 100,
        val: (Number(s.pieces ?? 0) * buy) / 100,
      };
    }),
  );

  // ── 16. Supplier ledger ──────────────────────────────────────────────────
  const { data: supBal } = await db
    .from("v_supplier_balance")
    .select("*")
    .eq("depot_id", depot);

  sheet(
    wb,
    "Supplier Ledger",
    [
      { header: "Supplier", key: "name", width: 28 },
      { header: "Type", key: "kind" },
      { header: "Opening payable", key: "open" },
      { header: "Purchased", key: "buy" },
      { header: "Adjusted", key: "adj" },
      { header: "Paid as expense", key: "pay" },
      { header: "Paid as supplier payment", key: "sp" },
      { header: "Still payable", key: "due" },
    ],
    (supBal ?? []).map((s) => ({
      name: supName.get(s.supplier_id as number) ?? "",
      kind: s.kind,
      open: money(s.opening_payable),
      buy: money(s.purchased_paise),
      adj: money(s.adjusted_paise),
      pay: money(s.paid_paise),
      sp: money(s.settled_paise),
      due: money(s.payable_paise),
    })),
  );

  const buf = await wb.xlsx.writeBuffer();
  const safe = ((depotRow?.company_name as string) || scope.depotName || "depot")
    .replace(/[^a-z0-9]+/gi, "-")
    .toLowerCase();

  return new Response(buf as ArrayBuffer, {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${safe}-${fy.label}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
