// The governed credit floor (CREDIT_FLOOR_POLICY.md): how far below zero a participant account may
// go. Every participant sees the number with its provenance (who decided it, how, why, when it is
// due for review) and the constitutional bounds it must stay within. The community authority sets
// it directly while ordinary governance is off; once it is on, a change is an ordinary proposal.
import { creditFloorApi, ordinaryGovernanceApi } from './api.js';
import { formatAmount } from './economic.jsx';
import { ProposalCard } from './ordinary-governance.jsx';
import { floorToMinor, depthOf } from './credit-floor-amounts.js';
export { floorToMinor, depthOf };
const React = window.__IDAX_MODULE_SDK__.React;
const { useState, useEffect, useMemo } = React;

function today(plusDays) { const d = new Date(); d.setUTCDate(d.getUTCDate() + plusDays); return d.toISOString().slice(0, 10); }

/** The floor in force and where it comes from; reused by the economic profile. */
export function CreditFloorProvenance({ t, view, compact }) {
  if (!view) return null;
  const amount = <strong>{formatAmount(String(view.creditFloorMinor), view.unitScale)} {view.unitCode}</strong>;
  const policy = view.policy;
  if (!policy) return <p data-testid="credit-floor-provenance">{t('creditFloor')}: {amount} <small>{t('creditFloorDefault')}</small></p>;
  return <div data-testid="credit-floor-provenance">
    <p>{t('creditFloor')}: {amount} <small>{t('creditFloorPolicyLine').replace('{version}', policy.version)
      .replace('{how}', t('creditFloorDecided' + policy.decided_via)).replace('{date}', String(policy.created_at).slice(0, 10))}</small></p>
    {!compact && <blockquote>{policy.explanation}</blockquote>}
    <p><small>{t('creditFloorReviewBy').replace('{date}', String(policy.review_by).slice(0, 10))}</small>
      {view.reviewOverdue && <> · <span role="alert" data-testid="credit-floor-review-overdue">{t('creditFloorReviewOverdue')}</span></>}</p>
  </div>;
}

function PolicyForm({ t, view, onSubmit, submitLabel, busy }) {
  const [depth, setDepth] = useState(() => depthOf(view.creditFloorMinor, view.unitScale));
  const [reviewBy, setReviewBy] = useState(() => today(Math.min(180, view.bounds.reviewMaxDays)));
  const [explanation, setExplanation] = useState('');
  const [error, setError] = useState('');
  const submit = (e) => {
    e.preventDefault(); setError('');
    const creditFloorMinor = floorToMinor(depth, view.unitScale);
    if (creditFloorMinor == null) { setError(t('creditFloorDepthInvalid')); return; }
    onSubmit({ creditFloorMinor, reviewBy, explanation });
  };
  return <form className="stir-form" onSubmit={submit} data-testid="credit-floor-form">
    <label>{t('creditFloorDepth').replace('{unit}', view.unitCode)}
      <input required inputMode="decimal" value={depth} onChange={e => setDepth(e.target.value)} data-testid="credit-floor-depth"/></label>
    <p><small>{t('creditFloorDepthHint').replace('{max}', depthOf(view.bounds.lowestAllowedMinor, view.unitScale) + ' ' + view.unitCode)}</small></p>
    <label>{t('creditFloorReviewDate')}<input required type="date" min={today(1)} max={today(view.bounds.reviewMaxDays)} value={reviewBy}
      onChange={e => setReviewBy(e.target.value)} data-testid="credit-floor-review"/></label>
    <label className="stir-wide">{t('creditFloorExplanation')}<textarea required maxLength={2000} value={explanation}
      onChange={e => setExplanation(e.target.value)} data-testid="credit-floor-explanation"/></label>
    {error && <p role="alert">{error}</p>}
    <div className="stir-actions stir-wide"><button disabled={busy} data-testid="credit-floor-submit">{submitLabel}</button></div>
  </form>;
}

export function CreditFloorPage({ sdk, t }) {
  const api = useMemo(() => creditFloorApi(sdk, sdk.activeTenantId), [sdk.activeTenantId]);
  const governance = useMemo(() => ordinaryGovernanceApi(sdk, sdk.activeTenantId), [sdk.activeTenantId]);
  const auth = sdk.useAuth ? sdk.useAuth() : null;
  const can = (permission) => Boolean(auth?.hasPermission?.(permission));
  const [view, setView] = useState(undefined);
  const [history, setHistory] = useState([]);
  const [proposals, setProposals] = useState([]);
  const [error, setError] = useState(''); const [notice, setNotice] = useState(''); const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    api.view().then(v => {
      setView(v);
      governance.proposals(v.communityId).then(all => setProposals(all.filter(p => p.proposal_type === 'CREDIT_FLOOR_POLICY_CHANGE'))).catch(() => setProposals([]));
    }).catch(e => { setView(null); setError(t(e.message.replace('stir.', ''))); });
    api.history().then(setHistory).catch(() => setHistory([]));
  }, [api, revision]);
  const run = async (fn, done) => {
    setBusy(true); setError(''); setNotice('');
    try { await fn(); setNotice(t(done)); setRevision(n => n + 1); }
    catch (e) { setError(e.status === 403 ? t('creditFloorNotAllowed') : t(e.message.replace('stir.', ''))); }
    finally { setBusy(false); }
  };
  if (view === undefined) return <section className="stir-panel"><p>{t('loading')}</p></section>;
  return <section className="stir-panel" data-testid="credit-floor-page">
    <h2>{t('creditFloorTitle')}</h2>
    <p>{t('creditFloorIntro')}</p>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {view && <>
      <CreditFloorProvenance t={t} view={view}/>
      <p data-testid="credit-floor-bounds"><small>{t(view.bounds.fromConstitution ? 'creditFloorBounds' : 'creditFloorBoundsDefault')
        .replace('{max}', depthOf(view.bounds.lowestAllowedMinor, view.unitScale) + ' ' + view.unitCode)
        .replace('{days}', view.bounds.reviewMaxDays)}</small></p>
      <p><small>{t('creditFloorNeverMovesBalance')}</small></p>

      {!view.ordinaryGovernanceEnabled && can('stir.governance.manage') && <details data-testid="credit-floor-direct">
        <summary>{t('creditFloorSetDirect')}</summary>
        <p><small>{t('creditFloorSetDirectHint')}</small></p>
        <PolicyForm t={t} view={view} busy={busy} submitLabel={t('creditFloorApply')}
          onSubmit={r => run(() => api.set(r), 'creditFloorApplied')}/>
      </details>}
      {view.ordinaryGovernanceEnabled && can('stir.governance.vote') && <details data-testid="credit-floor-propose">
        <summary>{t('creditFloorPropose')}</summary>
        <p><small>{t('creditFloorProposeHint')}</small></p>
        <PolicyForm t={t} view={view} busy={busy} submitLabel={t('creditFloorSubmitProposal')}
          onSubmit={r => run(() => governance.proposeCreditFloorChange(view.communityId, r), 'creditFloorProposed')}/>
      </details>}
      {view.ordinaryGovernanceEnabled && !can('stir.governance.vote') && <p><small>{t('creditFloorByVoteOnly')}</small></p>}

      {proposals.length > 0 && <>
        <h3>{t('creditFloorProposals')}</h3>
        {proposals.map(p => <ProposalCard key={p.id} sdk={sdk} t={t} proposal={p} onChanged={() => setRevision(n => n + 1)}/>)}
      </>}

      <h3>{t('creditFloorHistory')}</h3>
      {history.length === 0 ? <p>{t('creditFloorNoHistory')}</p> :
        <table className="stir-table" data-testid="credit-floor-history"><thead><tr>
          <th>{t('creditFloorVersion')}</th><th>{t('creditFloorLimit')}</th><th>{t('creditFloorHow')}</th><th>{t('creditFloorWhen')}</th><th>{t('creditFloorReviewDate')}</th><th>{t('creditFloorExplanation')}</th>
        </tr></thead><tbody>{history.map(h => <tr key={h.id}>
          <td>v{h.version}</td><td>{formatAmount(String(h.credit_floor_minor), view.unitScale)} {view.unitCode}</td>
          <td>{t('creditFloorDecided' + h.decided_via)}</td><td>{String(h.created_at).slice(0, 10)}</td>
          <td>{String(h.review_by).slice(0, 10)}</td><td>{h.explanation}</td></tr>)}</tbody></table>}
    </>}
  </section>;
}
