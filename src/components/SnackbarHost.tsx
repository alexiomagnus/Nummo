import { useI18n } from '../i18n/I18nProvider';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { StyleSheet, View } from 'react-native';
import { Snackbar } from 'react-native-paper';
import { radius, spacing } from '../theme/tokens';

type Notify = (message: string) => void;
const SnackbarContext = createContext<Notify>(() => {});
export const useSnackbar = (): Notify => useContext(SnackbarContext);

// 5 s (user's request, 22 November: 3 s since 17 November, then 4 s the same day; still within the 4–10 s of Material 3);
// «Chiudi» dismisses earlier.
const snackbarDuration = 5000;

// Transient notifications (M3 snackbar). `bottomOffset` keeps it above the navigation bar.
export function SnackbarProvider({ bottomOffset, onVisibleChange, children }: {
  bottomOffset: number; onVisibleChange?: (visible: boolean) => void; children: ReactNode;
}) {
  const { t } = useI18n();
  const [state, setState] = useState({ message: '', visible: false, id: 0 });
  const notify = useCallback<Notify>((message) => {
    setState((previous) => ({ message, visible: true, id: previous.id + 1 }));
    onVisibleChange?.(true);
  }, [onVisibleChange]);
  const dismiss = () => { setState((previous) => ({ ...previous, visible: false })); onVisibleChange?.(false); };
  const value = useMemo(() => notify, [notify]);
  const root = typeof document === 'undefined' ? null : document.getElementById('root');
  return (
    <SnackbarContext.Provider value={value}>
      {children}
      {/* Screens and their exit copies can open after a message is shown. Keep the notification above both. */}
      {root && createPortal(
        <View pointerEvents="box-none" style={styles.layer}>
          <Snackbar key={state.id} visible={state.visible} onDismiss={dismiss} duration={snackbarDuration}
            wrapperStyle={{ bottom: bottomOffset + spacing.sm }}
            style={{ borderRadius: radius.control }} action={{ label: t("Chiudi"), onPress: dismiss }}>
            {t(state.message)}
          </Snackbar>
        </View>,
        root,
      )}
    </SnackbarContext.Provider>
  );
}

const styles = StyleSheet.create({
  layer: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 1100 },
});
