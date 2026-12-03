/**
 * Lecture du webhook `transaction.success`. Seuls les champs confirmés par la
 * documentation officielle sont utilisés : id, reference, status, amount,
 * currency, charged, net_amount. Aucun champ n'est supposé en dehors de ceux-là.
 */

export type TransactionSuccess = {
  transactionId: string;
  reference: string | null;
  status: string;
  amount: string | null;
  charged: string | null;
  currency: string | null;
};

export type ParsedWebhook =
  | { kind: "ignored"; event: string }
  | { kind: "invalid"; reason: string }
  | { kind: "transaction_success"; transaction: TransactionSuccess };

function text(value: unknown, max = 200): string | null {
  if (typeof value === "string" && value.trim()) return value.trim().slice(0, max);
  if (typeof value === "number" && Number.isFinite(value)) return String(value);

  return null;
}

export function parseWebhook(payload: unknown): ParsedWebhook {
  if (typeof payload !== "object" || payload === null) {
    return { kind: "invalid", reason: "payload_not_object" };
  }

  const { event, data } = payload as { event?: unknown; data?: unknown };

  if (typeof event !== "string") return { kind: "invalid", reason: "missing_event" };

  if (event !== "transaction.success") return { kind: "ignored", event: event.slice(0, 60) };

  if (typeof data !== "object" || data === null) {
    return { kind: "invalid", reason: "missing_data" };
  }

  const d = data as Record<string, unknown>;
  const transactionId = text(d.id);
  const status = text(d.status);

  if (!transactionId) return { kind: "invalid", reason: "missing_transaction_id" };

  if (status?.toUpperCase() !== "SUCCESS") return { kind: "invalid", reason: "status_not_success" };

  return {
    kind: "transaction_success",
    transaction: {
      transactionId,
      reference: text(d.reference),
      status: "SUCCESS",
      amount: text(d.amount),
      charged: text(d.charged),
      currency: text(d.currency, 10),
    },
  };
}
