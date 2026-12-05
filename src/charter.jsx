// Who decides what, and what the community says about itself (COMMUNITY_CHARTER.md, R14/R15). Every
// participant reads it: the statement (scope, exclusions, initial convention, review), who holds each kind
// of authority now, and what is known, proposed and pending. A technical role is never shown as a vote.
import { charterApi, ordinaryGovernanceApi } from './api.js';
import { ProposalCard } from './ordinary-governance.jsx';
const React = window.__IDAX_MODULE_SDK__.React;
const { useState, useEffect, useMemo } = React;

export const CONVENTIONS = ['FIAT_ORIENTATION', 'TIME', 'BASKET', 'NO_NUMBER'];
const day = (value) => value ? String(value).slice(0, 10) : '';
function inDays(n) { const d = new Date(); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }

function StatementForm({ t, current, onSubmit, submitLabel, busy }) {
  const [form, setForm] = useState(() => ({ scope: current?.scope || '', exclusions: current?.exclusions || '',
    initialConvention: current?.initial_convention || 'NO_NUMBER', conventionNote: current?.convention_note || '', reviewBy: inDays(180) }));
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  return <form className="stir-form" data-testid="charter-form" onSubmit={e => { e.preventDefault(); onSubmit(form); }}>
    <label className="stir-wide">{t('charterScope')}<textarea required minLength={10} maxLength={2000} value={form.scope} onChange={set('scope')} data-testid="charter-scope"/></label>
    <label className="stir-wide">{t('charterExclusions')}<textarea required minLength={10} maxLength={2000} value={form.exclusions} onChange={set('exclusions')} data-testid="charter-exclusions"/></label>
    <label>{t('charterConvention')}<select value={form.initialConvention} onChange={set('initialConvention')} data-testid="charter-convention">
      {CONVENTIONS.map(c => <option key={c} value={c}>{t('charterConvention' + c)}</option>)}</select></label>
    <label>{t('charterReviewBy')}<input type="date" required min={inDays(1)} max={inDays(730)} value={form.reviewBy} onChange={set('reviewBy')} data-testid="charter-review"/></label>
    <label className="stir-wide">{t('charterConventionNote')}<textarea maxLength={2000} value={form.conventionNote} onChange={set('conventionNote')} data-testid="charter-note"/></label>
    <div className="stir-actions stir-wide"><button disabled={busy} data-testid="charter-submit">{submitLabel}</button></div>
  </form>;
}

export function CharterPage({ sdk, t, navigate }) {
  const api = useMemo(() => charterApi(sdk, sdk.activeTenantId), [sdk.activeTenantId]);
  const governance = useMemo(() => ordinaryGovernanceApi(sdk, sdk.activeTenantId), [sdk.activeTenantId]);
  const auth = sdk.useAuth ? sdk.useAuth() : null;
  const can = (p) => Boolean(auth?.hasPermission?.(p));
  const [view, setView] = useState(undefined), [proposals, setProposals] = useState([]);
  const [error, setError] = useState(''), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false), [revision, setRevision] = useState(0);
  useEffect(() => {
    api.overview().then(v => {
      setView(v);
      governance.proposals(v.communityId).then(all => setProposals(all.filter(p => p.proposal_type === 'COMMUNITY_CHARTER_CHANGE'))).catch(() => setProposals([]));
    }).catch(e => { setView(null); setError(t(e.message.replace('stir.', ''))); });
  }, [api, revision]);
  const run = async (fn, done) => {
    setBusy(true); setError(''); setNotice('');
    try { await fn(); setNotice(t(done)); setRevision(n => n + 1); }
    catch (e) { setError(e.status === 403 ? t('charterNotAllowed') : t(e.message.replace('stir.', ''))); }
    finally { setBusy(false); }
  };
  if (view === undefined) return <section className="stir-panel"><p>{t('loading')}</p></section>;
  if (view === null) return <section className="stir-panel"><h2>{t('charterTitle')}</h2>{error && <p role="alert">{error}</p>}</section>;
  const s = view.statement, keys = view.sevenKeys, og = view.ordinaryGovernance;
  return <section className="stir-panel" data-testid="charter-page">
    <h2>{t('charterTitle')}</h2>
    <p>{t('charterIntro')}</p>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}

    <h3>{t('charterStatement')}</h3>
    {s ? <div data-testid="charter-statement">
      <p><strong>{t('charterScope')}</strong>: {s.scope}</p>
      <p><strong>{t('charterExclusions')}</strong>: {s.exclusions}</p>
      <p><strong>{t('charterConvention')}</strong>: {t('charterConvention' + s.initial_convention)}{s.convention_note ? ` · ${s.convention_note}` : ''}</p>
      <p><small>{t('charterDecidedLine').replace('{version}', s.version).replace('{how}', t('creditFloorDecided' + s.decided_via)).replace('{date}', day(s.created_at)).replace('{review}', day(s.review_by))}</small></p>
    </div> : <p data-testid="charter-no-statement">{t('charterNoStatement')}</p>}

    <h3>{t('charterWhoDecides')}</h3>
    <div className="table-wrap"><table className="stir-table" data-testid="charter-authorities"><tbody>
      <tr><th>{t('charterRowDayToDay')}</th><td>{view.communityAuthority === 'ELECTORATE'
        ? t('charterElectorate').replace('{n}', og.electorateSize) : t('charterOwnersAdmins')}</td></tr>
      <tr><th>{t('charterRowRules')}</th><td>{keys.bootstrapped ? t('charterKeysActive').replace('{n}', keys.activeSeats).replace('{guardian}', t('charterGuardian' + keys.guardianStatus))
        : t('charterKeysNotSetUp')} · {t('charterConstitutionLine').replace('{version}', keys.constitutionVersion)}</td></tr>
      <tr><th>{t('creditFloorTitle')}</th><td>{view.creditFloor ? t('charterCreditDecided').replace('{version}', view.creditFloor.version).replace('{how}', t('creditFloorDecided' + view.creditFloor.decided_via))
        : t('charterCreditDefault')} <button type="button" className="stir-link" onClick={() => navigate('/stir/credit-floor')}>{t('charterSee')}</button></td></tr>
      <tr><th>{t('charterRowRetention')}</th><td>{view.retention ? t('charterRetentionLine').replace('{days}', view.retention.retention_period_days) : t('charterNotDecided')}</td></tr>
      <tr><th>{t('charterRowCases')}</th><td>{view.caseReview.configured ? t('charterCasesLine').replace('{n}', view.caseReview.reviewers).replace('{threshold}', view.caseReview.threshold) : t('charterNotDecided')}</td></tr>
    </tbody></table></div>
    <p><small>{t('charterRoleIsNotVote')}</small></p>

    <h3>{t('charterKnownProposedPending')}</h3>
    <ul data-testid="charter-kpp">
      <li><strong>{t('charterKnown')}</strong>: {t('charterKnownLine').replace('{references}', view.known.references).replace('{seeds}', view.known.seeds).replace('{definitions}', view.known.definitions)}</li>
      <li><strong>{t('essTitle')}</strong>: {t('charterEssentialLine').replace('{n}', view.known.essentialCategories ?? 0).replace('{pending}', view.pending.essentialClaims ?? 0)}
        {' '}<button type="button" className="stir-link" onClick={() => navigate('/stir/essential-needs')} data-testid="charter-essential-link">{t('charterSee')}</button></li>
      <li><strong>{t('charterProposed')}</strong>: {t('charterProposedLine').replace('{proposals}', view.proposed.referenceProposals).replace('{votes}', view.proposed.openVotes)}</li>
      <li><strong>{t('charterPending')}</strong>: {t('charterPendingLine').replace('{objections}', view.pending.openObjections).replace('{approved}', view.pending.approvedNotExecuted)}
        {view.pending.reviews.map(r => <span key={r.what}> · {t('charterReview' + r.what)} {r.reviewBy}{r.overdue && <strong role="alert"> ({t('charterOverdue')})</strong>}</span>)}</li>
    </ul>
    <p data-testid="charter-ready">{t(view.readyForFirstAgreement ? 'charterReady' : 'charterNotReady')}</p>

    {!og.enabled && can('stir.governance.manage') && <details data-testid="charter-direct"><summary>{t('charterSetDirect')}</summary>
      <p><small>{t('charterSetDirectHint')}</small></p>
      <StatementForm t={t} current={s} busy={busy} submitLabel={t('charterSave')} onSubmit={r => run(() => api.setStatement(r), 'charterSaved')}/>
    </details>}
    {og.enabled && can('stir.governance.vote') && <details data-testid="charter-propose"><summary>{t('charterPropose')}</summary>
      <StatementForm t={t} current={s} busy={busy} submitLabel={t('creditFloorSubmitProposal')} onSubmit={r => run(() => governance.proposeCharterChange(view.communityId, r), 'creditFloorProposed')}/>
    </details>}
    {proposals.length > 0 && <>{proposals.map(p => <ProposalCard key={p.id} sdk={sdk} t={t} proposal={p} onChanged={() => setRevision(n => n + 1)}/>)}</>}
  </section>;
}
