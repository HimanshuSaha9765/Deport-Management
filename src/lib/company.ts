import { db } from "@/lib/supabase/admin";

export type Company = { name: string; address: string; show: boolean };

/**
 * One place that answers "what goes at the top of a printout".
 *
 * Every print sheet in the app asked the database for the depot's name and
 * address separately, which meant the new "hide the letterhead" switch would
 * have had to be wired into each of them by hand. This reads both in one go.
 */
export async function getCompany(depotId: number): Promise<Company> {
  const [{ data: depot }, { data: settings }] = await Promise.all([
    db
      .from("depots")
      .select("name, company_name, address")
      .eq("id", depotId)
      .single(),
    db
      .from("settings")
      .select("print_company_header")
      .eq("id", true)
      .maybeSingle(),
  ]);

  return {
    name: (depot?.company_name as string) || (depot?.name as string) || "",
    address: (depot?.address as string) ?? "",
    // default to showing it: a missing column must never silently blank the
    // letterhead on every sheet in the business
    show: settings?.print_company_header !== false,
  };
}

/**
 * Just the switch, for the handful of print sheets that already load the
 * depot themselves and only need to know whether to show the letterhead.
 */
export async function printHeaderEnabled(): Promise<boolean> {
  const { data } = await db
    .from("settings")
    .select("print_company_header")
    .eq("id", true)
    .maybeSingle();
  return data?.print_company_header !== false;
}
