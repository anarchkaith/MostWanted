import DiscordAvatar from '../ui/DiscordAvatar';
import Button from '../ui/Button';
import { handleInternalLink } from '../../src/services/appNavigation';
import { useLocale } from '../../src/i18n/LocaleProvider.jsx';

export default function SessionActions({ user, canUseReports, isProfileScreen, onNavigate, onLogin, onHelp }) {
  const { t } = useLocale();
  return <>
    {user ? <a className="site-user-profile" href="/perfil" aria-current={isProfileScreen ? 'page' : undefined} onClick={event => handleInternalLink(event, onNavigate, '/perfil')}>
      <DiscordAvatar user={user} />
      <span><strong className="notranslate" translate="no">{user.globalName || user.username}</strong><small>{t('session.profile')}</small></span>
    </a> : <Button variant="secondary" onClick={onLogin}>{t('session.login')}</Button>}
    {canUseReports && <Button variant="secondary" onClick={onHelp} aria-label={t('session.helpLabel')}>{t('session.help')}</Button>}
  </>;
}
