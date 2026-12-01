"use client";
import { OrdersView } from "@/components/orders/orders-view";
import { useLocaleStore } from "@/lib/i18n";

export default function InboundPage() {
  const isTr = useLocaleStore((s) => s.locale) === "tr";
  return (
    <OrdersView
      fixedType="inbound"
      title={isTr ? "Mal Kabul Operasyonları" : "Inbound Operations"}
      subtitle={
        isTr
          ? "Satın alma ve transfer kabulleri — değişmez stok defteri üzerinden raflara stok kabulü"
          : "Purchase and transfer receipts — receive stock into bins through the immutable ledger"
      }
    />
  );
}
