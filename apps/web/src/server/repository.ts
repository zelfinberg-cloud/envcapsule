import type { DatabaseSync } from "node:sqlite";

export interface SubscriptionRow { paddle_subscription_id: string; paddle_customer_id: string | null; plan: string; status: string; current_period_end: string | null; last_event_occurred_at: string; updated_at: string }

/** Persistence boundary: the web app only talks to this interface (SQLite adapter below). */
export interface Repository {
  transaction<T>(fn: () => T): T;
  listSubscriptions(): SubscriptionRow[];
  getSubscription(id: string): SubscriptionRow | null;
  upsertSubscription(s: SubscriptionRow): void;
  insertWebhookEvent(e: { event_id: string; event_type: string; occurred_at: string; received_at: string }): boolean;
  completeWebhookEvent(id: string, outcome: string): void;
}

export class SqliteRepository implements Repository {
  constructor(private readonly db: DatabaseSync) {}
  transaction<T>(fn: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try { const out = fn(); this.db.exec("COMMIT"); return out; } catch (e) { this.db.exec("ROLLBACK"); throw e; }
  }
  listSubscriptions(): SubscriptionRow[] {
    return this.db.prepare("SELECT * FROM subscriptions ORDER BY updated_at DESC").all() as unknown as SubscriptionRow[];
  }
  getSubscription(id: string): SubscriptionRow | null {
    return (this.db.prepare("SELECT * FROM subscriptions WHERE paddle_subscription_id = ?").get(id) as unknown as SubscriptionRow | undefined) ?? null;
  }
  upsertSubscription(s: SubscriptionRow): void {
    this.db.prepare("INSERT INTO subscriptions (paddle_subscription_id, paddle_customer_id, plan, status, current_period_end, last_event_occurred_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (paddle_subscription_id) DO UPDATE SET paddle_customer_id = excluded.paddle_customer_id, plan = excluded.plan, status = excluded.status, current_period_end = excluded.current_period_end, last_event_occurred_at = excluded.last_event_occurred_at, updated_at = excluded.updated_at").run(s.paddle_subscription_id, s.paddle_customer_id, s.plan, s.status, s.current_period_end, s.last_event_occurred_at, s.updated_at);
  }
  insertWebhookEvent(e: { event_id: string; event_type: string; occurred_at: string; received_at: string }): boolean {
    return Number(this.db.prepare("INSERT OR IGNORE INTO webhook_events (event_id, event_type, occurred_at, received_at) VALUES (?, ?, ?, ?)").run(e.event_id, e.event_type, e.occurred_at, e.received_at).changes) === 1;
  }
  completeWebhookEvent(id: string, outcome: string): void {
    this.db.prepare("UPDATE webhook_events SET outcome = ? WHERE event_id = ?").run(outcome, id);
  }
}
