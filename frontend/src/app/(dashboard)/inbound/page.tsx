import { OrdersView } from "@/components/orders/orders-view";

export default function InboundPage() {
  return <OrdersView fixedType="inbound" title="Inbound Operations" subtitle="Purchase and transfer receipts — receive stock into bins through the immutable ledger" />;
}
