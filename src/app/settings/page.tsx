"use client";

import { FieldShell } from "@/components/field/field-shell";
import { SettingsPanels } from "@/components/settings/settings-panels";

export default function FieldSettingsPage() {
  return (
    <FieldShell subtitle="Appearance, notification tone, and this account" title="Settings">
      <SettingsPanels />
    </FieldShell>
  );
}
