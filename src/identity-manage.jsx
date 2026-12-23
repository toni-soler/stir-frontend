// Running identity verification (stir-doc IDENTITY_VERIFICATION.md). Each part shows only to whoever holds that role on
// STIR's own roster; the server decides, this only avoids offering what it would refuse. There is no way here to look
// up a person, and a picture exists on screen only while its reviewer has the review open.
import { identityApi, ordinaryGovernanceApi } from './api.js';
import { ProposalCard } from './ordinary-governance.jsx';
import { day } from './identity-pictures.js';
const React = window.__IDAX_MODULE_SDK__.React;
const { useState, useEffect, useMemo } = React;

const ROLES = ['KYC_REVIEWER', 'KYC_ADMIN', 'SECURITY_ADMIN'];
const OPERATIONS = ['LISTING_PUBLISH', 'OFFER_MAKE', 'ECONOMIC_ACTIVATION', 'TRADE_SIGN', 'HIGH_VALUE_TRADE'];
const APPROVE = ['DOCUMENT_AND_PERSON_CHECKED', 'RETURNING_PERSON'];
const REJECT = ['DOCUMENT_NOT_ACCEPTABLE', 'PERSON_DOES_NOT_MATCH', 'PICTURES_NOT_USABLE', 'SUSPECTED_MISUSE'];
const inDays = (n) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

function Picture({ api, t, review, picture }) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let current = null, gone = false;
    api.picture(review, picture.id).then(u => { if (gone) URL.revokeObjectURL(u); else { current = u; setUrl(u); } }).catch(() => {});
    return () => { gone = true; if (current) URL.revokeObjectURL(current); };
  }, [review, picture.id]);
  return <figure>{url && <img src={url} alt={t('idPicture' + picture.kind)} className="stir-identity-picture" data-testid={'review-picture-' + picture.kind}/>}<figcaption>{t('idPicture' + picture.kind)}</figcaption></figure>;
}

function Reviews({ api, t, run, busy, revision }) {
  const [queue, setQueue] = useState([]), [open, setOpen] = useState(null), [form, setForm] = useState({ decision: 'APPROVE', reason: APPROVE[0], assurance: '' });
  useEffect(() => { api.reviews().then(setQueue).catch(() => setQueue([])); }, [api, revision]);
  const reasons = form.decision === 'APPROVE' ? APPROVE : REJECT;
  const levels = open?.verification.requested === 'IA3' ? ['IA3', 'IA2'] : ['IA2'];
  const decide = (event) => { event.preventDefault(); run(async () => { await api.decide(open.verification.id, { decision: form.decision, reason: form.reason, assurance: form.decision === 'APPROVE' ? form.assurance || levels[0] : null }); setOpen(null); }, 'idReviewDone'); };
  return <section data-testid="identity-reviews"><h3>{t('idReviews')}</h3>
    <p><small>{t('idReviewsHint')}</small></p>
    {!open && (queue.length === 0 ? <p>{t('idReviewsNone')}</p> : queue.map(v => <article key={v.id} className="stir-panel" data-testid="identity-review-item">
      <p><strong>{v.documentType ? t('idDocument' + v.documentType) : '—'} {v.documentCountry}</strong> · {t('idHow' + v.requested)} · {t('idReviewUntil').replace('{date}', day(v.expiresAt))}</p>
      {v.signals.length > 0 && <p>{v.signals.map(s => t('idSignal' + s)).join(' · ')}</p>}
      {v.takenByOther ? <p><small>{t('idReviewByOther')}</small></p>
        : <button type="button" disabled={busy} data-testid="identity-take" onClick={() => run(async () => { setForm({ decision: 'APPROVE', reason: APPROVE[0], assurance: '' }); setOpen(await api.take(v.id)); })}>{t('idReviewOpen')}</button>}
    </article>))}
    {open && <article className="stir-panel" data-testid="identity-review-open">
      <p><strong>{t('idDeclared')}</strong>: {open.declaredType ? t('idDocument' + open.declaredType) : '—'} {open.declaredCountry} · <strong>{t('idRead')}</strong>: {open.verification.documentType ? t('idDocument' + open.verification.documentType) : '—'} {open.verification.documentCountry}</p>
      {open.faceScore != null && <p>{t('idFaceScore')}: {Number(open.faceScore).toFixed(2)} <small>({open.thresholdVersion})</small></p>}
      {open.verification.signals.length > 0 && <p>{t('idSignals')}: {open.verification.signals.map(s => t('idSignal' + s)).join(' · ')}</p>}
      <div className="stir-identity-pictures">{open.pictures.map(p => <Picture key={p.id} api={api} t={t} review={open.verification.id} picture={p}/>)}</div>
      <form className="stir-form" onSubmit={decide}>
        <label>{t('idDecision')}<select value={form.decision} data-testid="identity-decision" onChange={e => setForm({ ...form, decision: e.target.value, reason: (e.target.value === 'APPROVE' ? APPROVE : REJECT)[0] })}>
          <option value="APPROVE">{t('idApprove')}</option><option value="REJECT">{t('idReject')}</option></select></label>
        <label>{t('idReason')}<select value={form.reason} onChange={e => setForm({ ...form, reason: e.target.value })} data-testid="identity-reason">{reasons.map(r => <option key={r} value={r}>{t('idReason' + r)}</option>)}</select></label>
        {form.decision === 'APPROVE' && <label>{t('idLevel')}<select value={form.assurance || levels[0]} onChange={e => setForm({ ...form, assurance: e.target.value })}>{levels.map(l => <option key={l} value={l}>{t('idLevel' + l)}</option>)}</select></label>}
        <div className="stir-actions stir-wide"><button disabled={busy} data-testid="identity-decide">{t('idDecide')}</button><button type="button" className="secondary" onClick={() => setOpen(null)}>{t('cancel')}</button></div>
      </form>
    </article>}
  </section>;
}

function Settings({ api, t, run, busy, revision }) {
  const [view, setView] = useState(null), [form, setForm] = useState(null);
  useEffect(() => { api.settings().then(v => { setView(v); setForm(v.settings); }).catch(() => {}); }, [api, revision]);
  if (!view || !form) return null;
  return <section data-testid="identity-settings"><h3>{t('idSettings')}</h3>
    {!view.instanceEnabled && <p role="alert">{t('idInstanceOff')}</p>}
    <form className="stir-form" onSubmit={e => { e.preventDefault(); run(() => api.configure(form), 'idSaved'); }}>
      <label className="stir-wide stir-check"><input type="checkbox" checked={form.enabled} onChange={e => setForm({ ...form, enabled: e.target.checked })} data-testid="identity-enabled"/>{t('idEnabled')}</label>
      <label className="stir-wide stir-check"><input type="checkbox" checked={form.automaticApproval} onChange={e => setForm({ ...form, automaticApproval: e.target.checked })} data-testid="identity-automatic"/><span>{t('idAutomatic')}<br/><small>{t('idAutomaticHint')}</small></span></label>
      <label className="stir-wide">{t('idProvider')}<select value={form.provider} onChange={e => setForm({ ...form, provider: e.target.value })}>{view.providers.map(p => <option key={p.policy.key} value={p.policy.key}>{p.policy.key}</option>)}</select></label>
      <div className="stir-actions stir-wide"><button disabled={busy} data-testid="identity-save-settings">{t('save')}</button></div>
    </form>
    <ul>{view.providers.map(p => <li key={p.policy.key}><code>{p.policy.key}</code> · {t(p.policy.storesEvidence ? 'idProviderKeeps' : 'idProviderKeepsNothing').replace('{days}', p.policy.retentionDays)} · {t('idState' + p.state)}</li>)}</ul>
  </section>;
}

function Records({ api, t, run, busy, revision }) {
  const [rows, setRows] = useState([]), [page, setPage] = useState(0);
  useEffect(() => { api.verifications(page).then(setRows).catch(() => setRows([])); }, [api, page, revision]);
  return <section data-testid="identity-records"><h3>{t('idRecords')}</h3><p><small>{t('idRecordsHint')}</small></p>
    <div className="table-wrap"><table className="stir-table"><thead><tr><th>{t('idReference')}</th><th>{t('status')}</th><th>{t('idLevel')}</th><th>{t('idDocument')}</th><th>{t('idProvider')}</th><th>{t('idCreated')}</th><th>{t('idExpires')}</th><th>{t('idPictures')}</th><th/></tr></thead>
      <tbody>{rows.map(v => <tr key={v.id} data-testid="identity-record"><td><code>{v.id.slice(0, 8)}</code></td><td>{t('idStatus' + v.status)}{v.credentialStatus && v.credentialStatus !== 'ACTIVE' ? ' · ' + t('idCredential' + v.credentialStatus) : ''}</td>
        <td>{v.assurance || '—'}</td><td>{v.documentType ? t('idDocument' + v.documentType) : '—'} {v.documentCountry}</td><td>{v.provider}</td><td>{day(v.createdAt)}</td><td>{day(v.expiresAt) || '—'}</td>
        <td>{t(v.evidencePurged ? 'idDeleted' : 'idHeld')}</td>
        <td>{v.credentialStatus === 'ACTIVE' && <button type="button" className="secondary" disabled={busy} onClick={() => { if (window.confirm(t('idRevokeConfirm'))) run(() => api.revoke(v.credentialId), 'idSaved'); }}>{t('idRevoke')}</button>}</td></tr>)}</tbody></table></div>
    <div className="stir-actions"><button type="button" disabled={page === 0} onClick={() => setPage(n => n - 1)}>{t('previous')}</button><button type="button" disabled={rows.length < 50} onClick={() => setPage(n => n + 1)}>{t('next')}</button></div>
  </section>;
}

const FIGURES = ['activeSessions', 'pendingReviews', 'credentialsActive', 'credentialsExpiring', 'verifiedLast30Days', 'rejectedLast30Days', 'providerFailures', 'replayAttempts', 'duplicateDocuments'];
function Security({ api, t, run, busy, revision, canAct }) {
  const [view, setView] = useState(null);
  useEffect(() => { api.dashboard().then(setView).catch(() => {}); }, [api, revision]);
  if (!view) return null;
  const act = (work, question) => { if (window.confirm(t(question))) run(work, 'idSaved'); };
  return <section data-testid="identity-security"><h3>{t('idSecurity')}</h3>
    <p data-testid="identity-retention" role={view.retention.healthy ? 'status' : 'alert'}>{t(view.retention.healthy ? 'idRetentionOk' : 'idRetentionLate').replace('{held}', view.retention.evidenceHeld).replace('{late}', view.retention.evidencePastDeadline + view.retention.filesPastDeadline)}</p>
    {view.engine.reachable === false && <p role="alert">{t('idEngineDown')}</p>}
    <dl className="stir-details">{FIGURES.map(k => <React.Fragment key={k}><dt>{t('idFigure' + k)}</dt><dd>{view[k]}</dd></React.Fragment>)}</dl>
    {canAct && <details data-testid="identity-incident"><summary>{t('idIncident')}</summary><p><small>{t('idIncidentHint')}</small></p>
      <div className="stir-actions">
        <button type="button" className="secondary" disabled={busy} onClick={() => act(api.invalidateSessions, 'idConfirmSessions')}>{t('idEndSessions')}</button>
        <button type="button" className="secondary" disabled={busy} onClick={() => act(api.purgeEvidence, 'idConfirmPurge')}>{t('idPurgeAll')}</button>
        <button type="button" className="secondary" disabled={busy} onClick={() => act(api.forceReverification, 'idConfirmReverify')}>{t('idReverifyAll')}</button>
      </div>
      {view.settings.providers.map(p => <p key={p.policy.key}><code>{p.policy.key}</code> · {t('idState' + p.state)}{' '}
        {['ENABLED', 'DISABLED', 'COMPROMISED'].filter(s => s !== p.state).map(s => <button key={s} type="button" className="secondary" disabled={busy} onClick={() => act(() => api.providerState(p.policy.key, s), s === 'COMPROMISED' ? 'idConfirmCompromised' : 'idConfirmProvider')}>{t('idMark' + s)}</button>)}</p>)}
    </details>}
  </section>;
}

function Roster({ api, t, run, busy, roster }) {
  const [person, setPerson] = useState(''), [roles, setRoles] = useState([]);
  const toggle = (role) => setRoles(now => now.includes(role) ? now.filter(r => r !== role) : [...now, role]);
  return <section data-testid="identity-operators"><h3>{t('idOperators')}</h3><p><small>{t('idOperatorsHint')}</small></p>
    {roster.operators.length === 0 ? <p>{t('idOperatorsNone')}</p> : <ul>{roster.operators.map(o => <li key={o.userId}>{o.displayName || <code>{o.userId.slice(0, 8)}</code>} · {o.roles.map(r => t('idRole' + r)).join(', ')}
      {roster.youMayName && <> <button type="button" className="stir-link" onClick={() => { setPerson(o.userId); setRoles(o.roles); }}>{t('edit')}</button></>}</li>)}</ul>}
    {roster.youMayName && <form className="stir-form" onSubmit={e => { e.preventDefault(); run(async () => { await api.setRoles(person.trim(), roles); setPerson(''); setRoles([]); }, 'idSaved'); }}>
      <label className="stir-wide">{t('idPersonId')}<input required value={person} onChange={e => setPerson(e.target.value)} data-testid="identity-person"/></label>
      {ROLES.map(r => <label key={r} className="stir-wide stir-check"><input type="checkbox" checked={roles.includes(r)} onChange={() => toggle(r)} data-testid={'identity-role-' + r}/><span>{t('idRole' + r)}<br/><small>{t('idRoleHint' + r)}</small></span></label>)}
      <div className="stir-actions stir-wide"><button disabled={busy} data-testid="identity-save-roles">{t('save')}</button></div>
    </form>}
  </section>;
}

function Requirements({ api, sdk, t, run, busy, revision, can, changed }) {
  const governance = useMemo(() => ordinaryGovernanceApi(sdk, sdk.activeTenantId), [sdk.activeTenantId]);
  const [view, setView] = useState(null), [proposals, setProposals] = useState([]), [rules, setRules] = useState({}), [text, setText] = useState(''), [reviewBy, setReviewBy] = useState(inDays(180));
  useEffect(() => { api.requirements().then(v => {
    setView(v); setRules(Object.fromEntries((v.policy?.rules || []).map(r => [r.operation, r])));
    governance.proposals(v.communityId).then(all => setProposals(all.filter(p => p.proposal_type === 'IDENTITY_REQUIREMENT_CHANGE'))).catch(() => setProposals([]));
  }).catch(() => {}); }, [api, revision]);
  if (!view) return null;
  const direct = !view.ordinaryGovernanceEnabled && can('stir.governance.manage'), propose = view.ordinaryGovernanceEnabled && can('stir.governance.vote');
  const set = (operation, change) => setRules(now => ({ ...now, [operation]: { operation, assurance: '', maxAgeDays: null, amountFrom: null, ...now[operation], ...change } }));
  const submit = (event) => {
    event.preventDefault();
    const request = { explanation: text, reviewBy, rules: OPERATIONS.map(o => rules[o]).filter(r => r?.assurance).map(r => ({ ...r, maxAgeDays: r.maxAgeDays ? Number(r.maxAgeDays) : null, amountFrom: r.operation === 'HIGH_VALUE_TRADE' ? r.amountFrom : null })) };
    run(() => direct ? api.setRequirements(request) : governance.proposeIdentityRequirementChange(view.communityId, request), direct ? 'idSaved' : 'creditFloorProposed');
  };
  return <section data-testid="identity-requirements"><h3>{t('idRequirements')}</h3><p><small>{t('idRequirementsHint')}</small></p>
    {view.policy?.rules.length ? <><ul>{view.policy.rules.map(r => <li key={r.operation}>{t('idOperation' + r.operation)}{r.amountFrom ? ` (≥ ${r.amountFrom})` : ''}: {t('idLevel' + r.assurance)}{r.maxAgeDays ? ' · ' + t('idMaxAge').replace('{days}', r.maxAgeDays) : ''}</li>)}</ul>
      <p><small>{view.policy.explanation} · {t('charterDecidedLine').replace('{version}', view.policy.version).replace('{how}', t('creditFloorDecided' + view.policy.decided_via)).replace('{date}', day(view.policy.created_at)).replace('{review}', day(view.policy.review_by))}</small></p></>
      : <p data-testid="identity-no-requirements">{t('idRequirementsNone')}</p>}
    {(direct || propose) && <details><summary>{t('idRequirementsChange')}</summary><form className="stir-form" onSubmit={submit}>
      {OPERATIONS.map(o => <fieldset key={o} className="stir-wide stir-fieldset"><legend>{t('idOperation' + o)}</legend>
        <label>{t('idLevel')}<select value={rules[o]?.assurance || ''} onChange={e => set(o, { assurance: e.target.value })} data-testid={'identity-rule-' + o}><option value="">{t('idNotNeeded')}</option>{['IA2', 'IA3'].filter(l => l <= view.reachable).map(l => <option key={l} value={l}>{t('idLevel' + l)}</option>)}</select></label>
        {rules[o]?.assurance && <label>{t('idMaxAgeLabel')}<input type="number" min={1} max={365} value={rules[o].maxAgeDays || ''} onChange={e => set(o, { maxAgeDays: e.target.value })}/></label>}
        {o === 'HIGH_VALUE_TRADE' && rules[o]?.assurance && <label>{t('idAmountFrom')}<input required pattern="[1-9][0-9]*" value={rules[o].amountFrom || ''} onChange={e => set(o, { amountFrom: e.target.value })}/></label>}</fieldset>)}
      <label className="stir-wide">{t('idWhy')}<textarea required maxLength={2000} value={text} onChange={e => setText(e.target.value)} data-testid="identity-why"/></label>
      <label>{t('essReviewBy')}<input type="date" required min={inDays(1)} max={inDays(730)} value={reviewBy} onChange={e => setReviewBy(e.target.value)}/></label>
      <div className="stir-actions stir-wide"><button disabled={busy} data-testid="identity-save-requirements">{t(direct ? 'save' : 'creditFloorSubmitProposal')}</button></div>
    </form></details>}
    {proposals.map(p => <ProposalCard key={p.id} sdk={sdk} t={t} proposal={p} onChanged={changed}/>)}
  </section>;
}

export function IdentityManagePage({ sdk, t }) {
  const api = useMemo(() => identityApi(sdk, sdk.activeTenantId), [sdk.activeTenantId]);
  const auth = sdk.useAuth ? sdk.useAuth() : null, can = (p) => Boolean(auth?.hasPermission?.(p));
  const [roles, setRoles] = useState(null), [roster, setRoster] = useState(null);
  const [error, setError] = useState(''), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false), [revision, setRevision] = useState(0);
  const changed = () => setRevision(n => n + 1);
  useEffect(() => { Promise.all([api.me(), api.operators()]).then(([me, r]) => { setRoles(me.operatorRoles); setRoster(r); }).catch(e => setError(e.status === 403 ? t('idNotForAdministrators') : t(e.message.replace('stir.', '')))); }, [api, revision]);
  const run = async (work, done) => {
    setBusy(true); setError(''); setNotice('');
    try { await work(); if (done) { setNotice(t(done)); changed(); } } catch (e) { setError(t(e.message.replace('stir.', ''))); } finally { setBusy(false); }
  };
  if (!roles) return <section className="stir-panel">{error ? <p role="alert">{error}</p> : <p role="status">{t('loading')}</p>}</section>;
  const has = (...any) => any.some(r => roles.includes(r)), shared = { api, t, run, busy, revision };
  return <section className="stir-panel" data-testid="identity-manage-page"><h2>{t('idManage')}</h2>
    {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    {has('KYC_REVIEWER') && <Reviews {...shared}/>}
    {has('KYC_ADMIN', 'SECURITY_ADMIN') && <Security {...shared} canAct={has('SECURITY_ADMIN')}/>}
    {has('KYC_ADMIN') && <Settings {...shared}/>}
    {has('KYC_ADMIN', 'SECURITY_ADMIN') && <Records {...shared}/>}
    <Requirements {...shared} sdk={sdk} can={can} changed={changed}/>
    <Roster {...shared} roster={roster}/>
  </section>;
}
