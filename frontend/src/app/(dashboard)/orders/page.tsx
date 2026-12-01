"use client";
import { OrdersView } from "@/components/orders/orders-view";
import { useLocaleStore } from "@/lib/i18n";

export default function OrdersPage() {
  const isTr = useLocaleStore((s) => s.locale) === "tr";
  return (
    <OrdersView
      title={isTr ? "Siparişler" : "Orders"}
      subtitle={
        isTr
          ? "Tahsis, toplama ve sevkiyat iş akışıyla tüm mal kabul ve sevkiyat siparişleri"
          : "All inbound and outbound orders with allocation, picking and shipping workflow"
      }
    />
  );
}
