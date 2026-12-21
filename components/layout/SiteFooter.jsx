import { version as appVersion } from '../../package.json';
import { useLocale } from '../../src/i18n/LocaleProvider.jsx';

export default function SiteFooter() {
  const { t } = useLocale();
  return (
    <footer className="site-footer">
      <span className="site-footer__text">{t('footer.archive')}</span>
      <span className="site-footer__version" style={{ marginLeft: '8px' }}>v{appVersion}</span>
      <img src="/Logo.png" width="20" style={{ marginLeft: '8px' }} alt="Kaith's Rebels" className="site-footer__logo" />
    </footer>
  );
}
