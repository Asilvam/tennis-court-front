import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faMoneyBillTransfer } from "@fortawesome/free-solid-svg-icons";
import { Link } from "react-router-dom";
import { billingMoney, billingPeriodLabel, billingPeriodShortLabel, paymentStatusLabel } from "../utils/membershipPayments";
import type { BillingContext } from "../utils/membershipPayments";
import { MembershipEnrollment } from "./MembershipEnrollment";
import { MembershipBatchEnrollment } from "./MembershipBatchEnrollment";
import { MembershipHistoryReview } from "./MembershipHistoryReview";

export function AdminMembershipMember({
  context,
  onRegister,
  onChanged,
  onBusyChange,
  busy = false,
}: {
  context: BillingContext;
  onRegister: () => void;
  onChanged?: () => void | Promise<void>;
  onBusyChange?: (value: boolean) => void;
  busy?: boolean;
}) {
  const person = context.members.find((row) => row.id === context.memberId);
  if (!person) return null;
  const dues = context.dues.filter((row) => row.beneficiaryId === person.id);
  const isTitular = person.memberType === 'Titular';
  const isDependent = person.memberType === 'Carga' || person.memberType === 'Familiar';
  const dependents = isTitular && person.active
    ? context.members.filter(member => member.active && member.titularId === person.id &&
        (member.memberType === 'Carga' || member.memberType === 'Familiar'))
    : [];
  return (
    <section className="ap-member-dues" aria-label="Cuotas del socio">
      <div className="ap-section-heading">
        <h2>{isDependent ? 'Cuotas de la carga' : 'Cuotas del socio'}</h2>
        {person.memberType === 'Titular' && <button
          type="button"
          className="ap-primary"
          onClick={onRegister}
          disabled={
            !person.active ||
            !person.enrolled ||
            busy ||
            !context.dues.some(
              (row) =>
                row.status === "OPEN" &&
                context.members.some(
                  (member) => member.id === row.beneficiaryId && member.active && member.enrolled,
                ),
            )
          }
        >
          <FontAwesomeIcon icon={faMoneyBillTransfer} /> Registrar pago
        </button>}
      </div>
      {isTitular && (person.enrolled || context.members.length === 1 || person.canReenroll) && (
        person.active && person.enrolled && !person.canReenroll && person.memberType === 'Titular' ? (
          <div className="ap-advance-dues">
            <div className="ap-advance-dues-intro">
              <h3>Cuotas anticipadas</h3>
              <p>Genera mensualidades hasta 12 meses futuros para el titular y sus cargas habilitadas. Revisa los montos antes de confirmar. Generar cuotas no registra un pago.</p>
            </div>
            <MembershipEnrollment
              key={person.id}
              context={context}
              onSaved={onChanged || (() => {})}
              onBusyChange={onBusyChange}
            />
          </div>
        ) : (
          <MembershipEnrollment
            key={person.id}
            context={context}
            onSaved={onChanged || (() => {})}
            onBusyChange={onBusyChange}
          />
        )
      )}
      {isTitular && context.members.length > 1 &&
        !person.canReenroll &&
        context.members.some((row) => row.active && !row.enrolled) && (
          <MembershipBatchEnrollment
            key={`family-${person.id}`}
            familyMemberId={person.id}
            currentPeriod={context.billing?.currentPeriod}
            onSaved={onChanged || (() => {})}
            onBusyChange={onBusyChange}
          />
        )}
      {isTitular && !person.enrolled && person.historyReviewAvailable && (
        <MembershipHistoryReview
          memberId={person.id}
          onSaved={onChanged || (() => {})}
          onBusyChange={onBusyChange}
        />
      )}
      {!!person.billingPeriods?.length && (
        <details className="ap-membership-periods">
          <summary>Vigencia de mensualidades</summary>
          <ul>
            {person.billingPeriods.map((interval) => (
              <li key={interval.fromPeriod}>
                <strong>
                  {billingPeriodLabel(interval.fromPeriod)}
                  {interval.throughPeriod
                    ? ` a ${billingPeriodLabel(interval.throughPeriod)}`
                    : " en adelante"}
                </strong>
                <small>
                  {new Date(interval.approvedAt).toLocaleDateString("es-CL")} · {interval.reason}
                </small>
              </li>
            ))}
          </ul>
        </details>
      )}
      {dues.length ? (
        <table className="ap-table ap-dues-table">
          <thead>
            <tr>
              <th>Mes</th>
              <th>Vencimiento</th>
              <th>Monto</th>
              <th>Estado</th>
            </tr>
          </thead>
          <tbody>
            {dues.map((row) => (
              <tr key={row.id}>
                <td data-label="Mes">
                  <strong>
                    <span className="ap-due-period-full">{billingPeriodLabel(row.period)}</span>
                    <abbr className="ap-due-period-short" title={billingPeriodLabel(row.period)}>
                      {billingPeriodShortLabel(row.period)}
                    </abbr>
                  </strong>
                </td>
                <td data-label="Vencimiento">
                  {new Intl.DateTimeFormat("es-CL", { timeZone: "America/Santiago" }).format(
                    new Date(new Date(row.dueAt).getTime() - 1),
                  )}
                </td>
                <td data-label="Monto">
                  {billingMoney(row.amount)}
                  {row.pricingMode === "TEST" && <small className="ap-test">Prueba</small>}
                </td>
                <td data-label="Estado">
                  <span className={`ap-status ap-status--${row.status}`}>
                    {paymentStatusLabel(row.status)}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : person.enrolled ? (
        <p className="ap-empty">No hay cuotas generadas para este socio.</p>
      ) : null}
      {isDependent && person.titularId && context.members.length === 1 && (
        <Link to={`/adminpayments?memberId=${encodeURIComponent(person.titularId)}`}>Ver mensualidades del titular</Link>
      )}
      {dependents.length > 0 && (
        <section aria-label="Cargas del titular">
          <h3>Cargas del titular</h3>
          {dependents.map(member => (
            <details className="ap-membership-periods" key={member.id}>
              <summary>{member.name}</summary>
              <AdminMembershipMember context={{ ...context, memberId: member.id }} onRegister={onRegister} />
            </details>
          ))}
        </section>
      )}
    </section>
  );
}
