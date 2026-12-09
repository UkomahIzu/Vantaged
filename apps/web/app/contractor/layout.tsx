import React from "react";
import { ContractorAuthGuard } from "../../company/Director dashboard/components/ContractorAuthGuard";
import { OwnerFloatingDeskWidget } from "../../client/Owner dashboard/components/OwnerFloatingDeskWidget";

export default function ContractorLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ContractorAuthGuard>
      {children}
      <OwnerFloatingDeskWidget role="contractor" />
    </ContractorAuthGuard>
  );
}
