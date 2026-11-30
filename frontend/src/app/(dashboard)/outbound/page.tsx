import { OrdersView } from "@/components/orders/orders-view";

export default function OutboundPage() {
  return <OrdersView fixedType="outbound" title="Outbound Operations" subtitle="Sales order fulfilment: allocate, pick, pack and ship" />;
}
