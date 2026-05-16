import { ClipboardCheck, ListChecks, ReceiptText, Shield } from "lucide-react";
import { OpsLedgerActions } from "@/components/OpsLedgerActions";
import { StatusBadge } from "@/components/StatusBadge";
import { listRailRiskControls } from "@/lib/domain/rails";
import { formatMoney, railLabel } from "@/lib/domain/types";
import { getDashboardData } from "@/lib/server/queries";

export const dynamic = "force-dynamic";

export default async function OpsPage() {
  const business = await getDashboardData().catch(() => null);
  const batches = business?.batches ?? [];
  const latest = batches[0];
  const auditEvents = batches.flatMap((batch) => batch.auditEvents).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const policyDecisions = batches.flatMap((batch) => batch.policyDecisions).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const transfers = batches.flatMap((batch) => batch.requests.flatMap((request) => request.transfers.map((transfer) => ({ ...transfer, request }))));
  const railRiskControls = listRailRiskControls();
  const actionTransfers = (latest?.requests ?? []).flatMap((request) =>
    request.transfers.map((transfer) => ({
      id: transfer.id,
      requestId: request.id,
      rail: transfer.rail,
      status: transfer.status,
      reconciliationStatus: transfer.reconciliationStatus,
      externalRef: transfer.externalRef,
      payeeName: request.payee.displayName,
      amount: request.amount,
      currency: request.currency
    }))
  );

  return (
    <main className="page">
      <section className="section">
        <div className="sectionHeader">
          <div>
            <h1>Operations console</h1>
            <p>Policy, ledger, rail status, and reconciliation evidence</p>
          </div>
        </div>
      </section>
      <section className="workspace">
        <div>
          <div className="panel panelPad section">
            <div className="sectionHeader">
              <h2><ListChecks size={18} /> Risk controls by rail</h2>
            </div>
            <div className="tableScroll">
              <table className="requestTable" aria-label="Risk controls by rail">
                <thead>
                  <tr>
                    <th>Rail</th>
                    <th>Key risks</th>
                    <th>Controls</th>
                  </tr>
                </thead>
                <tbody>
                  {railRiskControls.map((item) => (
                    <tr key={item.rail}>
                      <td><strong>{railLabel(item.rail)}</strong></td>
                      <td>{item.keyRisks.join(", ")}</td>
                      <td>{item.controls.join(", ")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="sectionHeader">
            <h2><Shield size={18} /> Policy decisions</h2>
          </div>
          <div className="eventList">
            {policyDecisions.map((decision) => (
              <div className="eventRow" key={decision.id}>
                <div className="rowTitle">
                  <strong>{decision.reason}</strong>
                  <StatusBadge status={decision.outcome} />
                </div>
                <span className="muted">{decision.requestId ? `Request ${decision.requestId.slice(0, 8)}` : "Batch-level decision"}</span>
              </div>
            ))}
            {policyDecisions.length === 0 ? <div className="empty">No policy decisions yet.</div> : null}
          </div>

          <div className="sectionHeader" style={{ marginTop: 20 }}>
            <h2><ReceiptText size={18} /> Journal transactions</h2>
          </div>
          <div className="journalStack">
            {(latest?.ledgerTransactions ?? []).map((transaction) => (
              <div className="panel" key={transaction.id}>
                <div className="journalHeader">
                  <div>
                    <strong>{transaction.eventType.replaceAll("_", " ")}</strong>
                    <p className="muted">{transaction.memo}</p>
                  </div>
                  <span className="muted">{transaction.externalRef ?? transaction.idempotencyKey}</span>
                </div>
                <table className="requestTable" aria-label={`${transaction.eventType} ledger entries`}>
                  <thead>
                    <tr>
                      <th>Account</th>
                      <th>Direction</th>
                      <th>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {transaction.entries.map((entry) => (
                      <tr key={entry.id}>
                        <td>{entry.account}</td>
                        <td>{entry.direction}</td>
                        <td>{formatMoney(entry.amount, entry.currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
            {(latest?.ledgerTransactions ?? []).length === 0 ? <div className="empty">No journal transactions yet.</div> : null}
          </div>
        </div>

        <aside>
          <div className="panel panelPad section">
            <div className="sectionHeader">
              <h2><ReceiptText size={18} /> Ledger ops</h2>
            </div>
            <OpsLedgerActions batchId={latest?.id} transfers={actionTransfers} />
          </div>
          <div className="panel panelPad section">
            <div className="sectionHeader">
              <h2><ListChecks size={18} /> Rail transfers</h2>
            </div>
            <div className="eventList">
              {transfers.map((transfer) => (
                <div className="eventRow" key={transfer.id}>
                  <div className="rowTitle">
                    <strong>{railLabel(transfer.rail)}</strong>
                    <StatusBadge status={transfer.status} />
                  </div>
                  <span>{transfer.request.payee.displayName} · {formatMoney(transfer.request.amount, transfer.request.currency)}</span>
                  <span><StatusBadge status={transfer.reconciliationStatus} /></span>
                  <span className="muted">{transfer.externalRef}</span>
                </div>
              ))}
              {transfers.length === 0 ? <div className="empty">No rail transfers yet.</div> : null}
            </div>
          </div>
          <div className="panel panelPad">
            <div className="sectionHeader">
              <h2><ClipboardCheck size={18} /> Audit trail</h2>
            </div>
            <div className="eventList">
              {auditEvents.slice(0, 10).map((event) => (
                <div className="eventRow" key={event.id}>
                  <strong>{event.action.replaceAll("_", " ")}</strong>
                  <span>{event.actor}</span>
                  <span className="muted">{event.createdAt.toLocaleString()}</span>
                </div>
              ))}
              {auditEvents.length === 0 ? <div className="empty">No audit events yet.</div> : null}
            </div>
          </div>
        </aside>
      </section>
    </main>
  );
}
