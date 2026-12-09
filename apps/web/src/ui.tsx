import * as React from "react";
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
} from "@tanstack/react-table";
export { Button } from "./components/ui/button";
export type Row = Record<string, any>;
export const pretty = (s: string) =>
  s
    .toLowerCase()
    .replaceAll("_", " ")
    .replace(/^./, (c) => c.toUpperCase());
export const money = (v: unknown) => {
  if (v == null) return "—";
  const n = BigInt(String(v)),
    a = n < 0n ? -n : n;
  return (
    (n < 0n ? "−" : "") +
    "₹" +
    (a / 100n).toLocaleString("en-IN") +
    "." +
    String(a % 100n).padStart(2, "0")
  );
};
export const pct = (n: number) =>
  new Intl.NumberFormat("en", {
    style: "percent",
    maximumFractionDigits: 2,
  }).format(n);
export function Table({
  rows,
  cols,
  onPick,
}: {
  rows: Row[];
  cols: [string, string, ((v: any, r: Row) => React.ReactNode)?][];
  onPick?: (r: Row) => void;
}) {
  const columns = React.useMemo<ColumnDef<Row>[]>(
    () =>
      cols.map(([accessorKey, header, render]) => ({
        accessorKey,
        header,
        cell: (c) => {
          const v = c.getValue();
          return render ? render(v, c.row.original) : String(v ?? "—");
        },
      })),
    [cols],
  );
  const t = useReactTable({
    data: rows,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });
  return (
    <div className="scroll">
      <table>
        <thead>
          {t.getHeaderGroups().map((g) => (
            <tr key={g.id}>
              {g.headers.map((h) => (
                <th key={h.id}>
                  {flexRender(h.column.columnDef.header, h.getContext())}
                </th>
              ))}
            </tr>
          ))}
        </thead>
        <tbody>
          {t.getRowModel().rows.map((r) => (
            <tr
              key={r.id}
              className={onPick ? "clickable" : ""}
              tabIndex={onPick ? 0 : undefined}
              onClick={() => onPick?.(r.original)}
              onKeyDown={(e) => {
                if (e.key === "Enter") onPick?.(r.original);
              }}
            >
              {r.getVisibleCells().map((c) => (
                <td key={c.id}>
                  {flexRender(c.column.columnDef.cell, c.getContext())}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <p className="empty">No records found.</p>}
    </div>
  );
}
export function Fields({ values }: { values: Row | null }) {
  return (
    <dl>
      {Object.entries(values ?? {})
        .filter(
          ([k, v]) =>
            ![
              "fileId",
              "id",
              "ordinal",
              "ledgerId",
              "settlementId",
              "runId",
            ].includes(k) &&
            v !== null &&
            typeof v !== "object",
        )
        .map(([k, v]) => (
          <React.Fragment key={k}>
            <dt>{pretty(k.replace(/([A-Z])/g, " $1"))}</dt>
            <dd>
              {["amount", "net", "fee", "amountDifference"].includes(k)
                ? money(v)
                : typeof v === "number" && !Number.isInteger(v)
                  ? v.toFixed(4)
                  : String(v)}
            </dd>
          </React.Fragment>
        ))}
    </dl>
  );
}
