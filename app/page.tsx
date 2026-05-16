import { Banknote, Boxes, Gauge, Landmark, ShieldAlert, Users } from "lucide-react";
import { BatchActions } from "@/components/BatchActions";
import { CreateBatchButton } from "@/components/CreateBatchButton";
import { StatusBadge } from "@/components/StatusBadge";
import { formatMoney, railLabel } from "@/lib/domain/types";
import { getDashboardData } from "@/lib/server/queries";

export const dynamic = "force-dynamic";

export default async function PayerPage() {
  const business = await getDashboardData().catch(() => null);

  if (!business) {
    return (
      <main className="page">
        <div className="empty">Run the database setup commands, then reload the platform.</div>
      </main>
    );
  }

  const batches = business.batches;
  const activeBatch = batches[0];
  const totalPending = batches.reduce((sum, batch) => sum + (["DRAFT", "NEEDS_APPROVAL", "APPROVED", "SUBMITTED"].includes(batch.status) ? batch.totalAmount : 0), 0);
  const blockedRequests = batches.flatMap((batch) => batch.requests).filter((request) => request.status === "BLOCKED").length;
  const settledTransfers = batches.flatMap((batch) => batch.requests.flatMap((request) => request.transfers)).filter((transfer) => transfer.status === "SETTLED").length;

  return (
    <main className="page">
      <section className="section">
        <div className="sectionHeader">
          <div>
            <h1>Payer control tower</h1>
            <p>{business.name}</p>
          </div>
          <CreateBatchButton />
        </div>
        <div className="metricGrid">
          <Metric icon={<Banknote size={18} />} label="Funding" value={formatMoney(business.fundingBalance)} />
          <Metric icon={<Boxes size={18} />} label="Pending" value={formatMoney(totalPending)} />
          <Metric icon={<ShieldAlert size={18} />} label="Blocked" value={`${blockedRequests}`} />
          <Metric icon={<Gauge size={18} />} label="Settled Transfers" value={`${settledTransfers}`} />
        </div>
      </section>

      <section className="workspace">
        <div>
          <div className="sectionHeader">
            <h2>Payment batches</h2>
          </div>
          <div className="batchList">
            {batches.map((batch) => (
              <article className="batchRow" key={batch.id}>
                <div>
                  <div className="rowTitle">
                    <div>
                      <h3>{batch.name}</h3>
                      <p className="muted">{batch.requests.length} payments</p>
                    </div>
                    <StatusBadge status={batch.status} />
                  </div>
                  <table className="requestTable" aria-label={`${batch.name} payment requests`}>
                    <thead>
                      <tr>
                        <th>Payee</th>
                        <th>Amount</th>
                        <th>Rail</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {batch.requests.map((request) => (
                        <tr key={request.id}>
                          <td>
                            <strong>{request.payee.displayName}</strong>
                            <br />
                            <span className="muted">{request.purpose}</span>
                          </td>
                          <td>{formatMoney(request.amount, request.currency)}</td>
                          <td>{railLabel(request.selectedRail ?? request.requestedRail)}</td>
                          <td>
                            <StatusBadge status={request.status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="panelPad">
                  <p className="muted">Batch total</p>
                  <h2>{formatMoney(batch.totalAmount, batch.currency)}</h2>
                  <BatchActions batchId={batch.id} status={batch.status} />
                </div>
              </article>
            ))}
          </div>
        </div>

        <aside className="panel panelPad">
          <div className="sectionHeader">
            <h2>Control flow</h2>
          </div>
          <div className="flow">
            <FlowNode label="Portal / API" />
            <FlowNode label="Intake" />
            <FlowNode label="Orchestrator" />
            <FlowNode label="Policy" />
            <FlowNode label="Ledger" />
          </div>
          <div className="sectionHeader" style={{ marginTop: 18 }}>
            <h2>Agent output</h2>
          </div>
          <div className="agentStack">
            {(activeBatch?.recommendations ?? []).slice(0, 12).map((item) => (
              <div className={`agentItem ${item.severity}`} key={item.id}>
                <strong>{item.agentName}</strong>
                <span>{item.summary}</span>
                <span className="agentMeta">{item.action.replaceAll("_", " ")} · {Math.round(item.confidence * 100)}%</span>
              </div>
            ))}
            {activeBatch?.recommendations.length === 0 ? <div className="empty">No agent recommendations yet.</div> : null}
          </div>
        </aside>
      </section>
    </main>
  );
}

function Metric({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="metric">
      <span>
        {icon} {label}
      </span>
      <strong>{value}</strong>
    </div>
  );
}

function FlowNode({ label }: { label: string }) {
  return (
    <div className="flowNode">
      <Landmark size={18} />
      {label}
    </div>
  );
}
