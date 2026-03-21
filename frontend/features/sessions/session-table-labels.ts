/*
CALLING SPEC:
  import { currentTableLabel, defaultTableLabel } from "@/features/sessions/session-table-labels";

  defaultTableLabel(1) -> "AC1"
  defaultTableLabel(2) -> "AC3"
  defaultTableLabel(3) -> "Table 3"

Purpose:
  - Keep session table fallback labels consistent across session UI flows.
*/

const DEFAULT_NAMED_TABLES: Record<number, string> = {
  1: "AC1",
  2: "AC3",
};

export function defaultTableLabel(tableNumber: number) {
  return DEFAULT_NAMED_TABLES[tableNumber] ?? `Table ${tableNumber}`;
}

export function currentTableLabel(tableName: string | null | undefined, tableNumber: number) {
  return tableName?.trim() || defaultTableLabel(tableNumber);
}
