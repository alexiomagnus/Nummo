import { useContext, type ReactNode } from 'react';
import { Portal as PaperPortal } from 'react-native-paper';
import { FundsShownContext } from '../features/funds/fundsShown';
import { I18nContext } from '../i18n/I18nProvider';

// The one portal of the app. Paper draws the children beside the app, above the open archive, where what the workspace provides is lost:
// amounts were in euro whatever the archive's currency, and funds showed even when hidden (27 December). Here they go along with the content.
export function Portal({ children }: { children: ReactNode }) {
  const messages = useContext(I18nContext), fundsShown = useContext(FundsShownContext);
  return <PaperPortal><I18nContext.Provider value={messages}><FundsShownContext.Provider value={fundsShown}>{children}</FundsShownContext.Provider></I18nContext.Provider></PaperPortal>;
}
