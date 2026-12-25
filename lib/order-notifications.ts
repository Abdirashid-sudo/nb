import type { SupabaseClient } from "@supabase/supabase-js";
import { sendOrderEvent } from "./email";
import type { CallerCtx } from "./server-state";

export type OrderEventName =
  | "order_submitted"
  | "order_assigned"
  | "order_picked_up"
  | "order_delivered";

/**
 * Best-effort client/driver notification for each agreed order event. Every
 * attempt is recorded in public.email_messages by sendOrderEvent's tracking.
 */
export async function notifyOrderEvent(
  sb: SupabaseClient,
  ctx: CallerCtx,
  input: { orderId: number; event: OrderEventName; detail?: string }
): Promise<void> {
  try {
    const { data: order } = await sb
      .from("orders")
      .select("id,from_site,to_site,organization_id,account_slot,driver_slot")
      .eq("id", input.orderId)
      .maybeSingle();
    if (!order) return;

    let clientId = (order.organization_id as string | null) ?? null;
    let client:
      | {
          name?: string | null;
          contact_email?: string | null;
          billing_contact_email?: string | null;
          registration_email?: string | null;
        }
      | null = null;
    if (clientId) {
      const { data } = await sb
        .from("clients")
        .select("name,contact_email,billing_contact_email,registration_email")
        .eq("id", clientId)
        .maybeSingle();
      client = data;
    } else if (order.account_slot != null) {
      const { data } = await sb
        .from("clients")
        .select("id,name,contact_email,billing_contact_email,registration_email")
        .eq("slot", Number(order.account_slot))
        .maybeSingle();
      client = data;
      clientId = (data as { id?: string } | null)?.id ?? null;
    }

    const recipients = new Set<string>();
    for (const value of [
      client?.contact_email,
      client?.billing_contact_email,
      client?.registration_email,
    ]) {
      if (value && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) recipients.add(value);
    }
    if (order.driver_slot != null) {
      const { data: driver } = await sb
        .from("profiles")
        .select("email")
        .eq("account_type", "staff")
        .eq("role", "Driver")
        .eq("driver_idx", Number(order.driver_slot))
        .maybeSingle();
      if (driver?.email) recipients.add(String(driver.email));
    }
    if (recipients.size === 0 && ctx.email) recipients.add(ctx.email);

    const detailParts = [
      `${order.from_site} → ${order.to_site}`,
      client?.name ? `Client: ${client.name}` : "",
      input.detail ?? "",
    ].filter(Boolean);
    const subjectMap: Record<OrderEventName, string> = {
      order_submitted: `Order NB-${input.orderId} submitted`,
      order_assigned: `Order NB-${input.orderId} assigned`,
      order_picked_up: `Order NB-${input.orderId} picked up`,
      order_delivered: `Order NB-${input.orderId} delivered`,
    };
    await sendOrderEvent({
      to: Array.from(recipients),
      event: input.event,
      subject: subjectMap[input.event],
      orderId: input.orderId,
      detail: detailParts.join(" · "),
      track: {
        sb,
        purpose: input.event,
        clientId,
        entityType: "order",
        entityId: String(input.orderId),
      },
    });
  } catch {
    // Notifications never block the operational action.
  }
}
