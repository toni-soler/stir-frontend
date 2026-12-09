import { LISTING_LANGUAGES, MAX_LISTING_TRANSLATIONS, listingLanguage } from './catalog-client.js';

const React = window.__IDAX_MODULE_SDK__.React;

/** A language's own name in the reader's language (Español, English…), without a key per language and locale. */
export function languageName(code, uiLocale) {
  try { return new Intl.DisplayNames([listingLanguage(uiLocale) || 'en'], { type: 'language' }).of(code) || code; }
  catch { return code; }
}

/** The listing editor's languages (MULTILINGUAL_LISTINGS.md): the language of the title and description above,
 * and the same text in other languages. A reader whose language is not here reads the default text. */
export function ListingLanguagesFields({ t, value, change, uiLocale }) {
  const translations = value.translations || [];
  const used = [value.defaultLocale, ...translations.map((row) => row.locale)].filter(Boolean);
  const free = (current) => LISTING_LANGUAGES.filter((code) => code === current || !used.includes(code));
  const set = (index, key, next) => change('translations', translations.map((row, i) => (i === index ? { ...row, [key]: next } : row)));
  const add = () => { const code = free(null)[0]; if (code) change('translations', [...translations, { locale: code, title: '', description: '' }]); };
  const remove = (index) => change('translations', translations.filter((_, i) => i !== index));
  const names = (codes) => codes.map((code) => <option key={code} value={code}>{languageName(code, uiLocale)}</option>);
  return <fieldset className="stir-wide stir-languages" data-testid="listing-languages">
    <legend>{t('listingLanguages')}</legend>
    <label>{t('listingDefaultLanguage')}
      <select data-testid="listing-default-language" value={value.defaultLocale || ''} onChange={(e) => change('defaultLocale', e.target.value || null)}>
        {!translations.length && <option value="">{t('listingLanguageNotStated')}</option>}
        {names(free(value.defaultLocale))}
      </select>
      <small>{t('listingDefaultLanguageHint')}</small>
    </label>
    {translations.map((row, index) => <div className="stir-translation" key={index} data-testid={`listing-translation-${index}`}>
      <label>{t('listingTranslationLanguage')}
        <select data-testid="translation-language" value={row.locale} onChange={(e) => set(index, 'locale', e.target.value)}>{names(free(row.locale))}</select>
      </label>
      <label>{t('title')} *<input data-testid="translation-title" maxLength={160} required value={row.title} onChange={(e) => set(index, 'title', e.target.value)} /></label>
      <label className="stir-wide">{t('description')} *<textarea data-testid="translation-description" maxLength={8000} required rows={4} value={row.description} onChange={(e) => set(index, 'description', e.target.value)} /></label>
      <button type="button" className="secondary" data-testid="translation-remove" onClick={() => remove(index)}>{t('listingRemoveLanguage')}</button>
    </div>)}
    {value.defaultLocale && translations.length < MAX_LISTING_TRANSLATIONS && free(null).length > 0
      && <button type="button" className="secondary" data-testid="listing-add-language" onClick={add}>{t('listingAddLanguage')}</button>}
  </fieldset>;
}

/** Which languages a listing is in, a way to read it in another one, and a note when the reader's is missing. */
export function ListingLanguagesView({ t, listing, uiLocale, onChoose }) {
  if (!listing?.languages || listing.languages.length < 2 && !listing.missingLanguage) return null;
  return <p className="stir-languages-line" data-testid="listing-languages-view">
    {listing.missingLanguage && <small data-testid="listing-not-in-your-language">{t('listingNotInYourLanguage').replace('{language}', languageName(listing.shownLanguage, uiLocale))} </small>}
    {listing.languages.length > 1 && <small>{t('listingAlsoIn')} {listing.languages.map((code) => code === listing.shownLanguage
      ? <strong key={code}>{languageName(code, uiLocale)} </strong>
      : <button key={code} type="button" className="stir-link" data-testid={`listing-language-${code}`} onClick={() => onChoose(code)}>{languageName(code, uiLocale)} </button>)}</small>}
  </p>;
}
