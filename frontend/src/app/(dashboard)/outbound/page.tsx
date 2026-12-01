"use client";
import { OrdersView } from "@/components/orders/orders-view";
import { useLocaleStore } from "@/lib/i18n";

export default function OutboundPage() {
  const isTr = useLocaleStore((s) => s.locale) === "tr";
  return (
    <OrdersView
      fixedType="outbound"
      title={isTr ? "Sevkiyat Operasyonları" : "Outbound Operations"}
      subtitle={
        isTr
          ? "Satış siparişi karşılama: tahsis, toplama, paketleme ve sevkiyat"
          : "Sales order fulfilment: allocate, pick, pack and ship"
      }
    />
  );
}
