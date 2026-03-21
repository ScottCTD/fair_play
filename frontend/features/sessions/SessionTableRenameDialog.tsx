/*
CALLING SPEC:
  import { SessionTableRenameDialog } from "@/features/sessions/SessionTableRenameDialog";

  <SessionTableRenameDialog
    isSubmitting={false}
    onClose={fn}
    onReset={fn}
    onSubmit={fn}
    table={table}
  />

Purpose:
  - Edit one session table label.
*/

import React, { useState } from "react";

import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { View, Text } from "@/tw";
import type { SessionTableRow } from "@/features/shared/types";

function defaultTableLabel(tableNumber: number) {
  return `Table ${tableNumber}`;
}

function currentTableLabel(tableName: string | null | undefined, tableNumber: number) {
  return tableName?.trim() || defaultTableLabel(tableNumber);
}

export function SessionTableRenameDialog({
  isSubmitting,
  onClose,
  onReset,
  onSubmit,
  table,
}: {
  isSubmitting: boolean;
  onClose: () => void;
  onReset: (table: SessionTableRow) => void;
  onSubmit: (payload: { tableName: string; tableNumber: number }) => void;
  table: SessionTableRow | null;
}) {
  const [tableName, setTableName] = useState("");

  React.useEffect(() => {
    setTableName(table?.table_name ?? "");
  }, [table?.session_id, table?.table_number, table?.table_name]);

  if (!table) return null;

  const trimmedName = tableName.trim();
  const defaultLabel = defaultTableLabel(table.table_number);
  const currentLabel = currentTableLabel(table.table_name, table.table_number);
  const canSave = !isSubmitting && trimmedName.length > 0 && trimmedName !== currentLabel;
  const canReset = !isSubmitting && currentLabel !== defaultLabel;

  return (
    <Dialog visible={Boolean(table)} onClose={onClose} title="Rename table">
      <Text className="text-text-secondary text-sm">{defaultLabel}</Text>
      <Input
        label="Table name"
        value={tableName}
        onChangeText={setTableName}
        placeholder={defaultLabel}
      />
      <Text className="text-text-muted text-xs">
        Give this table a custom label for the current session, or reset it back to the default numbering.
      </Text>
      <View className="flex-row gap-3 pt-1">
        <Button variant="secondary" fullWidth onPress={onClose}>
          Cancel
        </Button>
        <Button variant="ghost" disabled={!canReset} fullWidth onPress={() => onReset(table)}>
          Reset
        </Button>
        <Button
          disabled={!canSave}
          loading={isSubmitting}
          fullWidth
          onPress={() => canSave && onSubmit({ tableName: trimmedName, tableNumber: table.table_number })}
        >
          Save
        </Button>
      </View>
    </Dialog>
  );
}
