"use client";

import { AdminFrame } from "../AdminFrame";
import { SettingsPanels } from "@/components/settings/settings-panels";

export default function SettingsPage() {
  return (
    <AdminFrame kicker="Appearance, notification tone, and this account" title="Settings">
      <SettingsPanels />
    </AdminFrame>
  );
}
