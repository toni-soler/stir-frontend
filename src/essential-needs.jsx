// Essential needs (ESSENTIAL_NEEDS.md, R13): the community names them, with reasons, scope, a declared access
// policy and its cost on everyone else. A person claims their need under a category with a private statement
// that only the community authority reads; everyone else sees only "verified essential need".
import { essentialNeedsApi, ordinaryGovernanceApi } from './api.js';
import { ProposalCard } from './ordinary-governance.jsx';
const React = window.__IDAX_MODULE_SDK__.React;
const { useState, useEffect, useMemo } = React;

export const ACCESS = ['PRIORITY', 'TURNS', 'RESERVE', 'PROVISIONAL'];
const day = (v) => v ? String(v).slice(0, 10) : '';
function inDays(n) { const d = new Date(); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
const blank = () => ({ code: '', name: '', reason: '', scope: '', access: 'PRIORITY', accessNote: '', cost: '' });

/** "Verified essential need" on a listing, with the declared access and its cost. Nothing private. */
export function EssentialBadge({ t, status }) {
  if (!status) return null;
  return <div className="stir-panel" data-testid="essential-badge">
    <p><strong>{t('essVerified').replace('{category}', status.categoryName)}</strong> · {t('essAccess' + status.access)}</p>
    {status.accessNote && <p><small>{status.accessNote}</small></p>}
    {status.cost && <p><small>{t('essCostLine').replace('{cost}', status.cost)}</small></p>}
  </div>;
}

/** On one's own open need: claim it is essential, privately. */
export function EssentialClaimForm({ sdk, t, listingId }) {
  const api = useMemo(() => essentialNeedsApi(sdk, sdk.activeTenantId), [sdk.activeTenantId]);
  const [policy, setPolicy] = useState(null), [mine, setMine] = useState([]);
  const [form, setForm] = useState({ categoryCode: '', statement: '' });
  const [error, setError] = useState(''), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false), [revision, setRevision] = useState(0);
  useEffect(() => { api.policy().then(v => setPolicy(v.policy)).catch(() => setPolicy(null)); api.mine().then(setMine).catch(() => setMine([])); }, [api, revision]);
  const live = mine.find(c => c.listingId === listingId && (c.status === 'PENDING' || c.status === 'VERIFIED'));
  const last = mine.find(c => c.listingId === listingId);
  if (!policy) return null;
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError(''); setNotice('');
    try { await api.claim({ listingId, categoryCode: form.categoryCode || policy.categories[0].code, statement: form.statement }); setNotice(t('essClaimSent')); setRevision(n => n + 1); }
    catch (err) { setError(t(err.message.replace('stir.', ''))); } finally { setBusy(false); }
  };
  return <details className="stir-panel" data-testid="essential-claim">
    <summary>{t('essClaimTitle')}</summary>
    <p><small>{t('essClaimHint')}</small></p>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {last && <p data-testid="essential-claim-status">{t('essClaimStatus' + last.status)}{last.decisionNote ? ` · ${last.decisionNote}` : ''}</p>}
    {live && live.status === 'PENDING' && <button type="button" className="secondary" disabled={busy}
      onClick={() => api.withdraw(live.id).then(() => setRevision(n => n + 1))}>{t('essWithdraw')}</button>}
    {!live && <form className="stir-form" onSubmit={submit}>
      <label>{t('essCategory')}<select value={form.categoryCode || policy.categories[0].code} onChange={e => setForm({ ...form, categoryCode: e.target.value })} data-testid="essential-category">
        {policy.categories.map(c => <option key={c.code} value={c.code}>{c.name}</option>)}</select></label>
      <label className="stir-wide">{t('essStatement')}<textarea required minLength={10} maxLength={2000} value={form.statement}
        onChange={e => setForm({ ...form, statement: e.target.value })} data-testid="essential-statement"/></label>
      <div className="stir-actions stir-wide"><button disabled={busy} data-testid="essential-submit">{t('essClaimSubmit')}</button></div>
    </form>}
  </details>;
}

function PolicyForm({ t, current, onSubmit, submitLabel, busy }) {
  const [categories, setCategories] = useState(() => current?.categories?.length ? current.categories.map(c => ({ ...blank(), ...c })) : [blank()]);
  const [reviewBy, setReviewBy] = useState(inDays(180));
  const set = (i, k, v) => setCategories(cs => cs.map((c, j) => j === i ? { ...c, [k]: k === 'code' ? v.toUpperCase().replace(/[^A-Z0-9_]/g, '') : v } : c));
  return <form className="stir-form" data-testid="essential-policy-form" onSubmit={e => { e.preventDefault(); onSubmit({ categories, reviewBy }); }}>
    {categories.map((c, i) => <fieldset key={i} className="stir-wide" data-testid="essential-category-fields"><legend>{t('essCategory')} {i + 1}</legend>
      <label>{t('essCode')}<input required pattern="[A-Z][A-Z0-9_]{1,29}" value={c.code} onChange={e => set(i, 'code', e.target.value)}/></label>
      <label>{t('essName')}<input required minLength={3} maxLength={80} value={c.name} onChange={e => set(i, 'name', e.target.value)}/></label>
      <label className="stir-wide">{t('essReason')}<textarea required minLength={10} maxLength={500} value={c.reason} onChange={e => set(i, 'reason', e.target.value)}/></label>
      <label className="stir-wide">{t('essScope')}<textarea maxLength={500} value={c.scope} onChange={e => set(i, 'scope', e.target.value)}/></label>
      <label>{t('essAccessLabel')}<select value={c.access} onChange={e => set(i, 'access', e.target.value)}>{ACCESS.map(a => <option key={a} value={a}>{t('essAccess' + a)}</option>)}</select></label>
      <label className="stir-wide">{t('essAccessNote')}<textarea maxLength={500} value={c.accessNote} onChange={e => set(i, 'accessNote', e.target.value)}/></label>
      <label className="stir-wide">{t('essCost')}<textarea required minLength={10} maxLength={500} value={c.cost} onChange={e => set(i, 'cost', e.target.value)}/></label>
      {categories.length > 1 && <button type="button" className="secondary" onClick={() => setCategories(cs => cs.filter((_, j) => j !== i))}>{t('essRemoveCategory')}</button>}
    </fieldset>)}
    <div className="stir-actions stir-wide">{categories.length < 20 && <button type="button" className="secondary" onClick={() => setCategories(cs => [...cs, blank()])}>{t('essAddCategory')}</button>}</div>
    <label>{t('essReviewBy')}<input type="date" required min={inDays(1)} max={inDays(730)} value={reviewBy} onChange={e => setReviewBy(e.target.value)}/></label>
    <div className="stir-actions stir-wide"><button disabled={busy} data-testid="essential-policy-submit">{submitLabel}</button></div>
  </form>;
}

export function EssentialNeedsPage({ sdk, t, navigate }) {
  const api = useMemo(() => essentialNeedsApi(sdk, sdk.activeTenantId), [sdk.activeTenantId]);
  const governance = useMemo(() => ordinaryGovernanceApi(sdk, sdk.activeTenantId), [sdk.activeTenantId]);
  const auth = sdk.useAuth ? sdk.useAuth() : null;
  const can = (p) => Boolean(auth?.hasPermission?.(p));
  const [view, setView] = useState(undefined), [pending, setPending] = useState(null), [proposals, setProposals] = useState([]);
  const [notes, setNotes] = useState({});
  const [error, setError] = useState(''), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false), [revision, setRevision] = useState(0);
  useEffect(() => {
    api.policy().then(v => {
      setView(v);
      governance.proposals(v.communityId).then(all => setProposals(all.filter(p => p.proposal_type === 'ESSENTIAL_NEEDS_POLICY_CHANGE'))).catch(() => setProposals([]));
    }).catch(e => { setView(null); setError(t(e.message.replace('stir.', ''))); });
    api.pending().then(setPending).catch(() => setPending(null));
  }, [api, revision]);
  const run = async (fn, done) => {
    setBusy(true); setError(''); setNotice('');
    try { await fn(); setNotice(t(done)); setRevision(n => n + 1); }
    catch (e) { setError(e.status === 403 ? t('essNotAllowed') : t(e.message.replace('stir.', ''))); } finally { setBusy(false); }
  };
  if (view === undefined) return <section className="stir-panel"><p>{t('loading')}</p></section>;
  const policy = view?.policy;
  return <section className="stir-panel" data-testid="essential-page">
    <h2>{t('essTitle')}</h2>
    <p>{t('essIntro')}</p>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {policy ? <div data-testid="essential-policy">
      <p><small>{t('charterDecidedLine').replace('{version}', policy.version).replace('{how}', t('creditFloorDecided' + policy.decided_via))
        .replace('{date}', day(policy.created_at)).replace('{review}', day(policy.review_by))}</small>
        {policy.reviewOverdue && <strong role="alert"> ({t('charterOverdue')})</strong>}</p>
      {policy.categories.map(c => <article key={c.code} className="stir-panel" data-testid="essential-category">
        <h3>{c.name} <small>({c.code})</small></h3>
        <p>{c.reason}</p>{c.scope && <p><small>{t('essScope')}: {c.scope}</small></p>}
        <p><strong>{t('essAccess' + c.access)}</strong>{c.accessNote ? ` · ${c.accessNote}` : ''}</p>
        <p><small>{t('essCostLine').replace('{cost}', c.cost)}</small></p>
      </article>)}
      <p><small>{t('essDeclaredNotAutomated')}</small></p>
    </div> : <p data-testid="essential-none">{t('essNone')}</p>}

    {view && !view.ordinaryGovernanceEnabled && can('stir.governance.manage') && <details data-testid="essential-direct"><summary>{t('essSetDirect')}</summary>
      <PolicyForm t={t} current={policy} busy={busy} submitLabel={t('essSave')} onSubmit={r => run(() => api.setPolicy(r), 'essSaved')}/></details>}
    {view && view.ordinaryGovernanceEnabled && can('stir.governance.vote') && <details data-testid="essential-propose"><summary>{t('essPropose')}</summary>
      <PolicyForm t={t} current={policy} busy={busy} submitLabel={t('creditFloorSubmitProposal')}
        onSubmit={r => run(() => governance.proposeEssentialNeedsChange(view.communityId, r), 'creditFloorProposed')}/></details>}
    {proposals.map(p => <ProposalCard key={p.id} sdk={sdk} t={t} proposal={p} onChanged={() => setRevision(n => n + 1)}/>)}

    {pending && <><h3>{t('essPendingTitle')}</h3><p><small>{t('essPendingHint')}</small></p>
      {pending.length === 0 ? <p>{t('essPendingNone')}</p> : pending.map(c => <article key={c.id} className="stir-panel" data-testid="essential-pending">
        <p><strong>{policy?.categories?.find(x => x.code === c.categoryCode)?.name || c.categoryCode}</strong> · <small>{day(c.createdAt)}</small>
          {' '}<button type="button" className="stir-link" onClick={() => navigate('/stir/listing/' + c.listingId)}>{t('essSeeNeed')}</button></p>
        <blockquote>{c.statement}</blockquote>
        <label className="stir-wide">{t('essDecisionNote')}<textarea maxLength={1000} value={notes[c.id] || ''} onChange={e => setNotes({ ...notes, [c.id]: e.target.value })} data-testid="essential-note"/></label>
        <div className="stir-actions">
          <button disabled={busy} data-testid="essential-verify" onClick={() => run(() => api.decide(c.id, { decision: 'VERIFIED', note: notes[c.id] || '' }), 'essDecided')}>{t('essVerify')}</button>
          <button className="secondary" disabled={busy} data-testid="essential-decline" onClick={() => run(() => api.decide(c.id, { decision: 'DECLINED', note: notes[c.id] || '' }), 'essDecided')}>{t('essDecline')}</button>
        </div>
      </article>)}</>}
  </section>;
}
