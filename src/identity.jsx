// Identity verification, as a person uses it (stir-doc IDENTITY_VERIFICATION.md). Pictures are redrawn on a canvas in
// the browser before they are sent (no location or camera data leaves the device), live only in this component's memory,
// and are never shown again by the server. The result is told plainly; anti-fraud detail never reaches this screen.
import { identityApi } from './api.js';
import { COUNTRIES, countryName, day, isWorking, pictureBlob, redraw } from './identity-pictures.js';
const React = window.__IDAX_MODULE_SDK__.React;
const { useState, useEffect, useMemo, useRef } = React;

const DOCUMENTS = ['ID_CARD', 'PASSPORT', 'RESIDENCE_PERMIT'];
const say = (t, e) => t(e.message.replace('stir.', ''));

/** "Verified identity" next to a name: yes or nothing. No level, date or country is public. */
export function VerifiedBadge({ sdk, t, userId }) {
  const api = useMemo(() => identityApi(sdk, sdk.activeTenantId), [sdk.activeTenantId]);
  const [verified, setVerified] = useState(false);
  useEffect(() => { setVerified(false); if (userId) api.badge(userId).then(r => setVerified(r.verified)).catch(() => {}); }, [api, userId]);
  return verified ? <span className="stir-badge" data-testid="identity-badge" title={t('idBadgeHint')}>✓ {t('idBadge')}</span> : null;
}

/** One picture: from the camera, or from a file where there is no camera. */
function Capture({ t, kind, challenge, onPicture, busy }) {
  const person = kind === 'SELFIE' || kind === 'SELFIE_CHALLENGE';
  const video = useRef(null), stream = useRef(null);
  const [live, setLive] = useState(false), [failed, setFailed] = useState(false);
  const stop = () => { stream.current?.getTracks().forEach(track => track.stop()); stream.current = null; setLive(false); };
  useEffect(() => stop, [kind]);
  const open = async () => {
    setFailed(false);
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: person ? 'user' : 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } });
      setLive(true); video.current.srcObject = stream.current; await video.current.play();
    } catch { stop(); setFailed(true); }
  };
  const shoot = async () => { const picture = await redraw(video.current, video.current.videoWidth, video.current.videoHeight); stop(); onPicture(picture); };
  const choose = async (event) => {
    const file = event.target.files?.[0]; event.target.value = '';
    if (file) { try { onPicture(await pictureBlob(file)); } catch { setFailed(true); } }
  };
  return <div className="stir-panel" data-testid={'identity-capture-' + kind}>
    <h3>{t('idPicture' + kind)}</h3>
    <p>{t(kind === 'SELFIE_CHALLENGE' ? 'idPictureHint' + challenge : 'idPictureHint' + kind)}</p>
    <video ref={video} playsInline muted className="stir-identity-video" hidden={!live}/>
    {failed && <p role="alert">{t('idCameraFailed')}</p>}
    <div className="stir-actions">
      {live ? <button type="button" disabled={busy} onClick={shoot} data-testid="identity-shoot">{t('idTakePicture')}</button>
        : <button type="button" disabled={busy} onClick={open}>{t('idOpenCamera')}</button>}
      <label className="stir-file">{t('idChooseFile')}<input type="file" accept="image/jpeg,image/png" capture={person ? 'user' : 'environment'} disabled={busy} onChange={choose} data-testid="identity-file"/></label>
    </div>
  </div>;
}

export function IdentityPage({ sdk, t, navigate }) {
  const api = useMemo(() => identityApi(sdk, sdk.activeTenantId), [sdk.activeTenantId]);
  const [me, setMe] = useState(null), [roster, setRoster] = useState(null);
  const [form, setForm] = useState({ assurance: 'IA3', documentType: 'ID_CARD', documentCountry: 'ES', consent: false });
  const [session, setSession] = useState(null), [done, setDone] = useState([]);
  const [error, setError] = useState(''), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false);
  const load = () => api.me().then(setMe);
  useEffect(() => { load().catch(e => setError(e.status === 403 ? t('idNotForAdministrators') : say(t, e))); api.operators().then(setRoster).catch(() => {}); }, [api]);
  const verification = me?.verification, working = isWorking(verification?.status);
  useEffect(() => {
    if (!working) return undefined;
    const timer = setInterval(() => load().catch(() => {}), 3000);
    return () => clearInterval(timer);
  }, [working]);
  const run = async (work) => {
    setBusy(true); setError(''); setNotice('');
    try { await work(); } catch (e) { setError(say(t, e)); if (e.message === 'stir.errorIDENTITY_SESSION_EXPIRED') { setSession(null); await load().catch(() => {}); } } finally { setBusy(false); }
  };
  const start = (event) => {
    event.preventDefault();
    run(async () => {
      const opened = await api.start({ assurance: form.assurance, documentType: form.documentType, documentCountry: form.documentCountry, consentVersion: form.consent ? me.consentVersion : null });
      setDone([]); setSession(opened);
      if (!opened.required.length) { await api.submit(opened.id, opened.sessionToken); setSession(null); await load(); }
    });
  };
  const send = (kind, picture) => run(async () => {
    const slot = await api.slot(session.id, session.sessionToken, kind);
    await api.upload(session.id, slot, picture);
    const all = [...done, kind]; setDone(all);
    if (session.required.every(k => all.includes(k))) { await api.submit(session.id, session.sessionToken); setSession(null); await load(); }
  });
  const cancel = () => run(async () => { await api.cancel(session?.id || verification.id); setSession(null); await load(); });
  const erase = () => { if (window.confirm(t('idEraseConfirm'))) run(async () => { await api.erase(); setSession(null); await load(); setNotice(t('idErased')); }); };
  if (!me) return <section className="stir-panel">{error ? <p role="alert">{error}</p> : <p role="status">{t('loading')}</p>}</section>;

  const verified = me.assurance !== 'IA0', next = session?.required.find(kind => !done.includes(kind));
  const canStart = me.available && !session && !working && verification?.status !== 'PENDING_REVIEW';
  return <section className="stir-panel" data-testid="identity-page">
    <h2>{t('idTitle')}</h2>
    <p>{t('idIntro')}</p>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    <div className="stir-panel" data-testid="identity-state">
      <p><strong data-testid="identity-assurance">{t('idLevel' + me.assurance)}</strong></p>
      {verified && <p><small>{t('idValidLine').replace('{from}', day(me.verifiedAt)).replace('{until}', day(me.expiresAt))}</small></p>}
      {verification && !session && verification.status !== 'VERIFIED' && <p data-testid="identity-status">
        {t(['REJECTED', 'FAILED', 'EXPIRED', 'CANCELLED'].includes(verification.status) ? 'idOutcome' + verification.outcomeCode : 'idStatus' + verification.status)}</p>}
      {verification?.evidenceDeleted && !session && <p data-testid="identity-purged"><small>{t('idPicturesDeleted')}</small></p>}
      {!session && ['COLLECTING', 'PENDING_REVIEW'].includes(verification?.status) && <button type="button" className="secondary" disabled={busy} onClick={cancel}>{t('idCancel')}</button>}
    </div>

    {!me.available && !session && <p data-testid="identity-unavailable">{t('idUnavailable')}</p>}
    {canStart && <form className="stir-form" onSubmit={start} data-testid="identity-start">
      <label>{t('idDocument')}<select value={form.documentType} onChange={e => setForm({ ...form, documentType: e.target.value })}>{DOCUMENTS.map(d => <option key={d} value={d}>{t('idDocument' + d)}</option>)}</select></label>
      <label>{t('idCountry')}<select value={form.documentCountry} onChange={e => setForm({ ...form, documentCountry: e.target.value })}>
        {COUNTRIES.map(c => [c, countryName(c, t('languageCode'))]).sort((a, b) => a[1].localeCompare(b[1])).map(([c, name]) => <option key={c} value={c}>{name}</option>)}</select></label>
      <label className="stir-wide">{t('idHow')}<select value={form.assurance} onChange={e => setForm({ ...form, assurance: e.target.value })} data-testid="identity-level">
        {['IA3', 'IA2'].map(level => <option key={level} value={level}>{t('idHow' + level)}</option>)}</select></label>
      <div className="stir-wide"><strong>{t('idConsentTitle')}</strong><ul>{[1, 2, 3, 4].map(n => <li key={n}>{t('idConsent' + n)}</li>)}</ul></div>
      <label className="stir-wide stir-check"><input type="checkbox" required checked={form.consent} onChange={e => setForm({ ...form, consent: e.target.checked })} data-testid="identity-consent"/>{t('idConsentAccept')}</label>
      <div className="stir-actions stir-wide"><button disabled={busy || !form.consent} data-testid="identity-begin">{t(verified ? 'idRenew' : 'idBegin')}</button></div>
    </form>}
    {session && next && <>
      <p role="status" data-testid="identity-progress">{t('idProgress').replace('{n}', done.length + 1).replace('{total}', session.required.length)}{busy ? ' · ' + t('idSending') : ''}</p>
      <Capture key={next} t={t} kind={next} challenge={session.challenge} busy={busy} onPicture={picture => send(next, picture)}/>
      <button type="button" className="secondary" disabled={busy} onClick={cancel}>{t('idCancel')}</button>
    </>}

    <h3>{t('idWhoTitle')}</h3>
    <p>{t('idWhoText')}</p>
    {roster?.operators.length > 0 && <ul data-testid="identity-roster">{roster.operators.map(o => <li key={o.userId}>{o.displayName || <code>{o.userId.slice(0, 8)}</code>} · {o.roles.map(r => t('idRole' + r)).join(', ')}</li>)}</ul>}
    <div className="stir-actions">
      {(me.operatorRoles.length > 0 || roster?.youMayName) && <button type="button" onClick={() => navigate('/stir/identity/manage')} data-testid="identity-manage">{t('idManage')}</button>}
      {(verification || verified) && <button type="button" className="secondary" disabled={busy} onClick={erase} data-testid="identity-erase">{t('idErase')}</button>}
    </div>
  </section>;
}
