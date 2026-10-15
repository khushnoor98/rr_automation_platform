import { query } from "./client.ts";

// Number allocation (db/migrations/0006_number_ledger.sql). Every UC-/ARB-/RR- number comes
// from allocateNumber(): one statement bumps the (kind, year) counter and writes the ledger
// row. It runs inside the request's own transaction, so a request that later fails rolls the
// counter back too — no burned numbers — and two concurrent requests queue on the counter row
// and get distinct numbers.

export type IdKind = "UC" | "ARB" | "RR";

export interface LedgerRow {
  id: string;
  kind: IdKind;
  year: number;
  seq: number;
  number: string;
  status: "reserved" | "used" | "voided";
  entity_id: string | null;
  allocated_by: string;
  allocated_at: string;
  used_at: string | null;
  voided_at: string | null;
  void_reason: string | null;
  external_ref: string | null;
}

// A reservation nobody turned into a record is released after this long.
export const RESERVATION_TTL_DAYS = 14;

export async function allocateNumber(kind: IdKind, userId: string): Promise<LedgerRow> {
  const rows = await query<LedgerRow>(
    `WITH c AS (
       INSERT INTO id_counters (kind, year, last_seq)
       VALUES (?::text, EXTRACT(YEAR FROM now())::int, 1)
       ON CONFLICT (kind, year) DO UPDATE SET last_seq = id_counters.last_seq + 1
       RETURNING kind, year, last_seq
     )
     INSERT INTO id_ledger (kind, year, seq, number, allocated_by)
     SELECT c.kind, c.year, c.last_seq,
            c.kind || '-' || c.year::text || '-' || lpad(c.last_seq::text, 3, '0'), ?::uuid
     FROM c RETURNING *`,
    [kind, userId]
  );
  return rows[0];
}

// Takes a number the caller reserved earlier. Throws a message the route can return as a 400.
export async function claimReserved(kind: IdKind, number: string, userId: string, isAdmin: boolean): Promise<LedgerRow> {
  const row = (await query<LedgerRow>("SELECT * FROM id_ledger WHERE number = ?", [number]))[0];
  if (!row || row.kind !== kind) throw new ClaimError(`${number} is not a ${kind} number`);
  if (row.status !== "reserved") throw new ClaimError(`${number} is already ${row.status}`);
  if (row.allocated_by !== userId && !isAdmin) throw new ClaimError(`${number} was reserved by someone else`);
  return row;
}

export async function markUsed(number: string, entityId: string): Promise<void> {
  await query(
    "UPDATE id_ledger SET status = 'used', entity_id = ?, used_at = now() WHERE number = ?",
    [entityId, number]
  );
}

export async function expireStaleReservations(): Promise<void> {
  await query(
    `UPDATE id_ledger SET status = 'voided', voided_at = now(), void_reason = 'expired'
     WHERE status = 'reserved' AND allocated_at < now() - (?::int * interval '1 day')`,
    [RESERVATION_TTL_DAYS]
  );
}

export class ClaimError extends Error {}
