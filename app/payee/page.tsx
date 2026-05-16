import {
  Bell,
  CheckCircle2,
  Clock3,
  CreditCard,
  FileCheck2,
  Mail,
  ShieldCheck,
  WalletCards
} from "lucide-react";
import { AddPaymentMethodForm } from "@/components/AddPaymentMethodForm";
import { StatusBadge } from "@/components/StatusBadge";
import { payeePayoutOptions } from "@/lib/domain/payee-options";
import { quoteRail } from "@/lib/domain/rails";
import { formatMoney, railLabel, type Rail } from "@/lib/domain/types";
import { prisma } from "@/lib/server/prisma";
import { toPaymentRequestSnapshot } from "@/lib/server/snapshots";

export const dynamic = "force-dynamic";

const payeePortalInclude = {
  methods: { orderBy: { createdAt: "asc" as const } },
  requests: {
    include: {
      batch: true,
      transfers: { orderBy: { createdAt: "desc" as const } },
      payee: { include: { methods: true } }
    },
    orderBy: { createdAt: "asc" as const }
  }
};

export default async function PayeePage() {
  const payee =
    (await prisma.payee.findFirst({ where: { email: "nora@example.com" }, include: payeePortalInclude }).catch(() => null)) ??
    (await prisma.payee.findFirst({ include: payeePortalInclude, orderBy: { displayName: "asc" } }).catch(() => null));

  if (!payee) {
    return (
      <main className="page">
        <div className="empty">Run the database setup commands, then reload the payee portal.</div>
      </main>
    );
  }

  const activeRequest =
    payee.requests.find((request) => !["SETTLED", "RECONCILED"].includes(request.status)) ?? payee.requests[0];
  const requestSnapshot = activeRequest ? toPaymentRequestSnapshot(activeRequest) : null;
  const activeTransfer = activeRequest?.transfers[0];
  const selectedRail = activeRequest?.selectedRail ?? activeRequest?.requestedRail ?? payee.preferredRail;
  const selectedQuote = requestSnapshot ? quoteRail(selectedRail as Rail, requestSnapshot.payee, requestSnapshot) : null;
  const methodRails = new Set(payee.methods.map((method) => method.rail));
  const timeline = buildTimeline(payee.verification, activeRequest?.status, activeTransfer?.status);

  return (
    <main className="page">
      <section className="section payeeHero">
        <div>
          <div className="eyebrow">
            <Mail size={14} />
            Payout invitation
          </div>
          <h1>{payee.displayName}, choose how you get paid</h1>
          <p>
            {activeRequest
              ? `${activeRequest.batch.name} invited you to receive ${formatMoney(activeRequest.amount, activeRequest.currency)} for ${activeRequest.purpose}.`
              : "You do not have an active payout invitation yet."}
          </p>
        </div>
        <div className="payeeHeroPanel">
          <span className="muted">Current payout</span>
          <strong>{activeRequest ? formatMoney(activeRequest.amount, activeRequest.currency) : formatMoney(0, payee.currency)}</strong>
          <StatusBadge status={activeRequest?.status ?? "NO_REQUEST"} />
        </div>
      </section>

      <section className="workspace">
        <div>
          <section className="section">
            <div className="flow payeeFlow">
              {timeline.map((step) => (
                <div className={`flowNode ${step.done ? "done" : step.active ? "active" : ""}`} key={step.label}>
                  {step.icon}
                  <span>{step.label}</span>
                  <small>{step.detail}</small>
                </div>
              ))}
            </div>
          </section>

          <section className="panel panelPad section">
            <div className="sectionHeader">
              <div>
                <h2>Choose payment method</h2>
                <p>Options show payee-facing labels while the platform still routes through controlled rails.</p>
              </div>
            </div>
            <div className="optionGrid">
              {payeePayoutOptions.map((option) => {
                const quote = requestSnapshot ? quoteRail(option.rail, requestSnapshot.payee, requestSnapshot) : null;
                const hasMethod = methodRails.has(option.rail);
                return (
                  <div className={`optionCard ${quote?.eligible ? "eligible" : ""}`} key={option.id}>
                    <div className="rowTitle">
                      <div>
                        <strong>{option.name}</strong>
                        <p className="muted">{option.payeeLabel}</p>
                      </div>
                      {hasMethod ? <StatusBadge status="ADDED" /> : null}
                    </div>
                    <div className="quoteLine">
                      <span>{quote ? formatMoney(quote.feeAmount, activeRequest?.currency) : "No quote"}</span>
                      <span>{quote ? formatEta(quote.etaMinutes) : "Pending invite"}</span>
                    </div>
                    <small className={quote?.eligible ? "okText" : "muted"}>
                      {quote?.eligible ? "Eligible for this payout" : quote?.reason ?? "No active payout to quote"}
                    </small>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="panel panelPad section">
            <div className="sectionHeader">
              <div>
                <h2>Add payout destination</h2>
                <p>Saved destinations are tokenized mock methods for the demo.</p>
              </div>
            </div>
            <AddPaymentMethodForm payeeId={payee.id} />
          </section>
        </div>

        <aside>
          <section className="panel panelPad section">
            <div className="sectionHeader">
              <h2>Identity</h2>
            </div>
            <div className="statusStack">
              <div className="statusRow">
                <ShieldCheck size={18} />
                <div>
                  <strong>{payee.verification === "verified" ? "Verified" : "Verification required"}</strong>
                  <p className="muted">
                    {payee.verification === "verified"
                      ? "Your profile can use verified-only rails."
                      : "Some payout methods stay unavailable until verification is complete."}
                  </p>
                </div>
              </div>
              <div className="statusRow">
                <FileCheck2 size={18} />
                <div>
                  <strong>{payee.sanctionsClear ? "Screening clear" : "Screening hold"}</strong>
                  <p className="muted">Risk score {payee.riskScore} for this demo profile.</p>
                </div>
              </div>
            </div>
          </section>

          <section className="panel panelPad section">
            <div className="sectionHeader">
              <h2>Confirm fees and speed</h2>
            </div>
            <div className="statusStack">
              <div className="statusRow">
                <WalletCards size={18} />
                <div>
                  <strong>{railLabel(selectedRail)}</strong>
                  <p className="muted">Selected or preferred rail</p>
                </div>
              </div>
              <div className="statusRow">
                <CreditCard size={18} />
                <div>
                  <strong>{selectedQuote ? formatMoney(selectedQuote.feeAmount, activeRequest?.currency) : "No fee yet"}</strong>
                  <p className="muted">{selectedQuote ? formatEta(selectedQuote.etaMinutes) : "Awaiting active payout"}</p>
                </div>
              </div>
              {selectedQuote && !selectedQuote.eligible ? <div className="empty">{selectedQuote.reason}</div> : null}
            </div>
          </section>

          <section className="panel panelPad">
            <div className="sectionHeader">
              <h2>Status updates</h2>
            </div>
            <div className="eventList">
              <div className="eventRow">
                <div className="rowTitle">
                  <strong>Invitation received</strong>
                  <StatusBadge status="RECEIVED" />
                </div>
                <span className="muted">{activeRequest?.createdAt.toLocaleString() ?? "No invitation date"}</span>
              </div>
              <div className="eventRow">
                <div className="rowTitle">
                  <strong>Batch status</strong>
                  <StatusBadge status={activeRequest?.batch.status ?? "NONE"} />
                </div>
                <span className="muted">Payer approval and submission happen outside the payee portal.</span>
              </div>
              {activeTransfer ? (
                <div className="eventRow">
                  <div className="rowTitle">
                    <strong>{railLabel(activeTransfer.rail)} transfer</strong>
                    <StatusBadge status={activeTransfer.status} />
                  </div>
                  <span className="muted">{activeTransfer.externalRef}</span>
                </div>
              ) : (
                <div className="empty">No rail transfer yet. The orchestrator creates one after payer approval.</div>
              )}
            </div>
          </section>
        </aside>
      </section>
    </main>
  );
}

function buildTimeline(verification: string, requestStatus?: string, transferStatus?: string) {
  return [
    {
      label: "Receive invite",
      detail: "Payout offer loaded",
      icon: <Bell size={18} />,
      done: Boolean(requestStatus),
      active: !requestStatus
    },
    {
      label: "Verify identity",
      detail: verification === "verified" ? "Verified" : "Required for some rails",
      icon: <ShieldCheck size={18} />,
      done: verification === "verified",
      active: verification !== "verified"
    },
    {
      label: "Choose method",
      detail: "Compare fees and speed",
      icon: <WalletCards size={18} />,
      done: Boolean(requestStatus && requestStatus !== "DRAFT"),
      active: requestStatus === "DRAFT"
    },
    {
      label: "Add destination",
      detail: "Tokenized demo method",
      icon: <CreditCard size={18} />,
      done: Boolean(requestStatus && requestStatus !== "DRAFT"),
      active: requestStatus === "DRAFT"
    },
    {
      label: "Confirm",
      detail: requestStatus?.replaceAll("_", " ") ?? "Awaiting payout",
      icon: <CheckCircle2 size={18} />,
      done: ["APPROVED", "SUBMITTED", "SETTLED", "RECONCILED"].includes(requestStatus ?? ""),
      active: ["ANALYZED", "NEEDS_APPROVAL"].includes(requestStatus ?? "")
    },
    {
      label: "Track status",
      detail: transferStatus?.replaceAll("_", " ") ?? "No transfer yet",
      icon: <Clock3 size={18} />,
      done: transferStatus === "SETTLED",
      active: Boolean(transferStatus && transferStatus !== "SETTLED")
    }
  ];
}

function formatEta(minutes: number) {
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 1440) return `${Math.round(minutes / 60)} hr`;
  const days = Math.round(minutes / 1440);
  return `${days} business day${days === 1 ? "" : "s"}`;
}
