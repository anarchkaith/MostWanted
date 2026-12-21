import CyberButtonLabel from '../ui/CyberButtonLabel';
import { handleInternalLink } from '../../src/services/appNavigation.js';
import { useLocale } from '../../src/i18n/LocaleProvider.jsx';

export default function AppHeader({ search = null, actions = null, onNavigate }) {
  const { language, enabled, changeLanguage, t } = useLocale();
  return (
    <header className="site-header">
      <a href="/inicio" className="site-brand" onClick={event => handleInternalLink(event, onNavigate, '/inicio')}>
        <img src="/Logo.png" alt="Kaith's Rebels" width="44" height="44" />
        <h1><CyberButtonLabel>MOST WANTED</CyberButtonLabel></h1>
      </a>
      {search}
      <div className="site-header__actions">
        {enabled && <label>{t('language.label')}{' '}
          <select value={language} onChange={event => changeLanguage(event.target.value)} aria-label={t('language.label')}>
            <option value="en">English</option>
            <option value="es">Español</option>
          </select>
        </label>}
        {actions}
      </div>
    </header>
  );
}
