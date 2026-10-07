/**
 * The letterhead block at the top of every print sheet.
 *
 * Whether it appears at all is a single setting (`settings.print_company_header`).
 * Some sheets go to people who have no business seeing the firm's details, and
 * some are printed onto paper that already carries them. Nothing else about
 * any layout changes — the title row, the table and the totals are untouched.
 */
export type Company = { name: string; address: string; show: boolean };

export default function PrintHeader({ company }: { company: Company }) {
  if (!company.show) return null;
  if (!company.name && !company.address) return null;

  return (
    <div className="mb-4 text-center">
      {company.name && (
        <div className="text-[17px] font-bold">{company.name}</div>
      )}
      {company.address && <div className="text-[11px]">{company.address}</div>}
    </div>
  );
}
