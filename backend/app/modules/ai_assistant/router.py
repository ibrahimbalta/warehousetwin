import json
import re
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from openai import OpenAI
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.deps import TenantContext, require
from app.core.security import utc_now
from app.db.session import get_db
from app.modules.ai_assistant.tools import (
    tool_asset_downtime_oee,
    tool_detect_anomalies,
    tool_forecast_demand,
    tool_inventory_cost_drivers,
    tool_low_stock,
    tool_order_delay_risk,
    tool_overloaded_zones,
    tool_recommend_storage,
    tool_shortest_picking_route,
    tool_slotting_optimization,
    tool_slow_moving_products,
    tool_warehouse_utilization,
)
from app.modules.billing.models import AIConversation, AIMessage
from app.modules.billing.plans import consume_ai_quota

router = APIRouter(prefix="/ai", tags=["AI Warehouse Assistant"])


class ChatRequest(BaseModel):
    conversation_id: str | None = None
    warehouse_id: str | None = None
    message: str = Field(min_length=2, max_length=2000)


def _dispatch_tools(db: Session, org_id: str, question: str, warehouse_id: str | None) -> tuple[list[dict[str, Any]], str]:
    q = question.lower()
    calls: list[dict[str, Any]] = []
    sections: list[str] = []

    if any(k in q for k in ("low", "minimum", "min stock", "reorder", "shortage", "düşük", "kritik", "stok")):
        res = tool_low_stock(db, org_id)
        calls.append({"tool": "get_low_stock_products", "result": res})
        if res["count"] == 0:
            sections.append("No products are currently below minimum stock or reorder point.")
        else:
            top = ", ".join(f"{i['sku']} (avail {i['available']} / min {i['min_stock']})" for i in res["items"][:5])
            sections.append(f"**Low-Stock Products ({res['count']}):** {top}.")

    if any(k in q for k in ("utiliz", "highest", "capacity", "warehouse", "depo", "doluluk", "kapasite")):
        res = tool_warehouse_utilization(db, org_id)
        calls.append({"tool": "get_warehouse_utilization", "result": res})
        if not res["warehouses"]:
            sections.append("No warehouses are configured in this workspace yet.")
        else:
            top = res["warehouses"][0]
            summary = "; ".join(f"{w['code']} ({w['utilization_pct']}%)" for w in res["warehouses"][:4])
            sections.append(f"**Warehouse Utilization:** Highest is **{top['name']} ({top['code']})** at **{top['utilization_pct']}%** ({top['on_hand']} / {top['capacity']} units). Breakdown: {summary}.")

    if any(k in q for k in ("zone", "overload", "congest", "bölge", "aşırı")):
        res = tool_overloaded_zones(db, org_id)
        calls.append({"tool": "get_overloaded_zones", "result": res})
        if res["overloaded_zones"]:
            z_txt = ", ".join(f"{z['zone_code']} ({z['utilization_pct']}%)" for z in res["overloaded_zones"])
            sections.append(f"**Overloaded Zones (>= {res['threshold_pct']}%):** {z_txt}.")
        else:
            sections.append(f"No zones currently exceed {res['threshold_pct']}% utilization.")

    if any(k in q for k in ("slow", "dead", "yavaş", "hareketsiz")):
        res = tool_slow_moving_products(db, org_id)
        calls.append({"tool": "get_slow_moving_products", "result": res})
        if res["items"]:
            s_txt = ", ".join(f"{i['sku']} ({i['on_hand']} on hand)" for i in res["items"][:5])
            sections.append(f"**Slow-Moving Inventory (last {res['window_days']}d without issues):** {s_txt}.")
        else:
            sections.append("No slow-moving stock detected with zero issues in the last 30 days.")

    if any(k in q for k in ("store", "where", "slotting", "putaway", "nereye", "yerleştir")):
        sku_match = re.search(r"\b([A-Z]{2,}-[A-Z0-9-]+)\b", question)
        res = tool_recommend_storage(db, org_id, sku=sku_match.group(1) if sku_match else None, warehouse_id=warehouse_id)
        calls.append({"tool": "recommend_storage_location", "result": res})
        if res["recommendations"]:
            recs = ", ".join(f"{r['bin_code']} ({r['free_capacity']} free)" for r in res["recommendations"][:3])
            sections.append(f"**Recommended Storage Locations:** {recs} (prioritized by available capacity, ergonomic shelf height, and proximity to staging).")
        else:
            sections.append("No active bins with free capacity found.")

    if any(k in q for k in ("route", "pick", "shortest", "rota", "toplama")):
        res = tool_shortest_picking_route(db, org_id, warehouse_id)
        calls.append({"tool": "optimize_picking_route", "result": res})
        if res.get("stops"):
            seq = " -> ".join(s["bin_code"] for s in res["stops"])
            sections.append(f"**OR-Tools Aisle-Aware Route:** {seq} | Total distance **{res['total_distance_m']} m** (saved {res['distance_saved_pct']}% vs unoptimized {res['naive_distance_m']} m, ~{res['estimated_time_min']} min).")
        else:
            sections.append("No active stocked bins available to compute a picking route.")

    if any(k in q for k in ("forecast", "next month", "predict", "demand", "tahmin", "gelecek ay")):
        res = tool_forecast_demand(db, org_id)
        calls.append({"tool": "forecast_next_month_demand", "result": res})
        if res.get("insufficient_history"):
            sections.append(f"**Demand Forecast (Data Warning):** {res['message']}")
        else:
            f_txt = ", ".join(f"{f['sku']} (~{f['expected_next_30d_units']} units)" for f in res["forecasts"][:5])
            sections.append(f"**30-Day Demand Forecast:** {f_txt}.")

    if any(k in q for k in ("anomal", "unusual", "spike", "anomali")):
        res = tool_detect_anomalies(db, org_id)
        calls.append({"tool": "detect_inventory_anomalies", "result": res})
        if res.get("insufficient_history"):
            sections.append("Insufficient movement history (<5 entries) to compute reliable anomaly z-scores.")
        elif res["anomalies"]:
            a_txt = ", ".join(f"{a['sku']} ({a['quantity_delta']} units, z={a['z_score']})" for a in res["anomalies"][:3])
            sections.append(f"**Movement Anomalies Detected:** {a_txt}.")
        else:
            sections.append("No statistical movement anomalies detected.")

    if any(k in q for k in ("delay", "late", "risk", "gecik", "sipariş")):
        res = tool_order_delay_risk(db, org_id)
        calls.append({"tool": "analyze_order_delay_risk", "result": res})
        if res["at_risk_count"] == 0:
            sections.append("**Order Delay Risk:** No open outbound orders currently face stock shortages or >24h aging.")
        else:
            o_txt = ", ".join(f"{o['order_number']} ({o['reason']})" for o in res["orders"][:5])
            sections.append(f"**Orders at Risk of Delay ({res['at_risk_count']}):** {o_txt}.")

    if any(k in q for k in ("cost", "expensive", "capital", "maliyet", "değer")):
        res = tool_inventory_cost_drivers(db, org_id)
        calls.append({"tool": "analyze_inventory_cost_drivers", "result": res})
        top_c = ", ".join(f"{c['sku']} (${c['value_usd']})" for c in res["top_cost_drivers"][:4]) or "None"
        sections.append(
            f"**Inventory Cost Analysis (30d):** Total valuation **${res['total_inventory_value_usd']}**; recent 30d inbound receipts **${res['recent_inbound_value_usd']}**. Top capital drivers: {top_c}."
        )

    if any(k in q for k in ("downtime", "oee", "machine", "makine", "duruş", "arıza")):
        res = tool_asset_downtime_oee(db, org_id, warehouse_id)
        calls.append({"tool": "analyze_asset_downtime_oee", "result": res})
        top_d = ", ".join(f"{a['asset_code']} ({a['downtime_minutes']} min)" for a in res["top_downtime_assets"][:4]) or "None"
        oee_str = f"**{res['oee_pct']}%**" if res["oee_pct"] is not None else "Insufficient work orders"
        sections.append(
            f"**Asset Downtime & OEE:** Total downtime **{res['total_downtime_minutes']} min** | Grounded OEE: {oee_str}. Highest downtime assets: {top_d}."
        )

    if any(k in q for k in ("closer", "move", "relocate", "yakın", "taşı")):
        res = tool_slotting_optimization(db, org_id, warehouse_id)
        calls.append({"tool": "optimize_slotting_proximity", "result": res})
        if res["candidates"]:
            c_txt = ", ".join(f"{c['sku']} (bin {c['current_bin']}, {c['travel_distance_m']}m, {c['outbound_30d_units']} out/30d)" for c in res["candidates"][:4])
            sections.append(f"**Recommended Slotting Moves (Closer to Picking/Staging):** {c_txt}.")
        else:
            sections.append("**Slotting Optimization:** No high-velocity SKUs are currently stored far (>15m) from staging.")

    if not calls:
        # Operational summary across core tools
        u = tool_warehouse_utilization(db, org_id)
        low = tool_low_stock(db, org_id)
        z = tool_overloaded_zones(db, org_id)
        calls.extend(
            [
                {"tool": "get_warehouse_utilization", "result": u},
                {"tool": "get_low_stock_products", "result": low},
                {"tool": "get_overloaded_zones", "result": z},
            ]
        )
        wh_sum = ", ".join(f"{w['code']} ({w['utilization_pct']}%)" for w in u["warehouses"][:3]) or "None"
        sections.append(
            f"**Operational Summary:** Warehouses: {wh_sum}. Low-stock SKUs: **{low['count']}**. Overloaded zones (>=80%): **{len(z['overloaded_zones'])}**. Ask about low stock, utilization, slow-moving SKUs, slotting, shortest picking route, demand forecast, or efficiency improvements."
        )

    ts = utc_now().strftime("%Y-%m-%d %H:%M:%S UTC")
    deterministic_answer = "\n\n".join(sections) + f"\n\n_Verified against live tenant database at {ts} (no fabricated metrics)._"
    return calls, deterministic_answer


@router.get("/conversations")
def list_conversations(ctx: TenantContext = Depends(require("ai:query")), db: Session = Depends(get_db)):
    rows = db.scalars(
        select(AIConversation)
        .where(AIConversation.organization_id == ctx.org_id, AIConversation.user_id == ctx.user.id)
        .order_by(AIConversation.updated_at.desc())
        .limit(30)
    ).all()
    return [{"id": c.id, "title": c.title, "warehouse_id": c.warehouse_id, "updated_at": c.updated_at} for c in rows]


@router.get("/conversations/{conversation_id}/messages")
def list_messages(conversation_id: str, ctx: TenantContext = Depends(require("ai:query")), db: Session = Depends(get_db)):
    conv = db.scalar(select(AIConversation).where(AIConversation.id == conversation_id, AIConversation.organization_id == ctx.org_id))
    if not conv:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Conversation not found")
    msgs = db.scalars(select(AIMessage).where(AIMessage.conversation_id == conv.id).order_by(AIMessage.created_at)).all()
    return [
        {
            "id": m.id,
            "role": m.role,
            "content": m.content,
            "tool_calls": m.tool_calls,
            "data_timestamp": m.data_timestamp,
            "created_at": m.created_at,
        }
        for m in msgs
    ]


@router.post("/chat")
def chat_with_assistant(payload: ChatRequest, ctx: TenantContext = Depends(require("ai:query")), db: Session = Depends(get_db)):
    consume_ai_quota(db, ctx.org_id)

    conv: AIConversation | None = None
    if payload.conversation_id:
        conv = db.scalar(select(AIConversation).where(AIConversation.id == payload.conversation_id, AIConversation.organization_id == ctx.org_id))
        if not conv:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Conversation not found")
    else:
        conv = AIConversation(
            organization_id=ctx.org_id,
            user_id=ctx.user.id,
            warehouse_id=payload.warehouse_id,
            title=payload.message[:60],
        )
        db.add(conv)
        db.flush()

    db.add(AIMessage(organization_id=ctx.org_id, conversation_id=conv.id, role="user", content=payload.message))

    tool_calls, answer = _dispatch_tools(db, ctx.org_id, payload.message, payload.warehouse_id)

    # Optional OpenAI enhancement using ONLY verified structured tool outputs
    settings = get_settings()
    if settings.OPENAI_API_KEY:
        try:
            client = OpenAI(api_key=settings.OPENAI_API_KEY)
            resp = client.chat.completions.create(
                model=settings.OPENAI_MODEL,
                temperature=0.2,
                messages=[
                    {
                        "role": "system",
                        "content": (
                            "You are BayTwin AI Operations Engine. Answer concisely using ONLY the structured tool JSON below. "
                            "Never fabricate inventory quantities, OEE, or metrics. Always preserve data timestamps and flag missing data."
                        ),
                    },
                    {"role": "user", "content": f"Question: {payload.message}\n\nVerified Tool Outputs:\n{json.dumps(tool_calls, default=str)}"},
                ],
            )
            if resp.choices and resp.choices[0].message.content:
                answer = resp.choices[0].message.content
        except Exception:
            pass

    now = utc_now()
    assistant_msg = AIMessage(
        organization_id=ctx.org_id,
        conversation_id=conv.id,
        role="assistant",
        content=answer,
        tool_calls=tool_calls,
        data_timestamp=now,
    )
    db.add(assistant_msg)
    citations: list[dict[str, str]] = []
    for tc in tool_calls:
        out = tc.get("output")
        if isinstance(out, list):
            for entry in out[:5]:
                if isinstance(entry, dict) and entry.get("sku"):
                    citations.append({"type": "sku", "label": entry["sku"], "href": "/inventory"})
                elif isinstance(entry, dict) and entry.get("warehouse_code"):
                    citations.append({"type": "warehouse", "label": entry["warehouse_code"], "href": "/digital-twin"})

    sources = sorted({str(tc.get("result", {}).get("source", tc.get("tool", "database"))) for tc in tool_calls})
    is_forecast = any(tc.get("tool") == "forecast_next_month_demand" for tc in tool_calls)

    db.commit()
    return {
        "conversation_id": conv.id,
        "message_id": assistant_msg.id,
        "role": "assistant",
        "content": answer,
        "tool_calls": tool_calls,
        "citations": citations,
        "provenance": {
            "classification": "FORECAST" if is_forecast else "ACTUAL",
            "data_sources": sources,
            "grounded_tools_count": len(tool_calls),
            "verified_at": now.isoformat(),
        },
        "data_timestamp": now,
    }
