import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { Portal } from './Portal';
import { spacing } from '../theme/tokens';
import { useSizeClass } from '../theme/useSizeClass';
import { AppDialog as Dialog } from './AppDialog';

// The small centred panel with a title, its content and two actions of the same length: change of mode, disconnecting the
// project, renaming a merchant (24 December, on request). `role`: `dialog` for a form, `alertdialog` for a confirmation.
export function DialogFrame({ visible, title, label = title, role = 'alertdialog', focusTextEntry, onDismiss, children, actions }: {
  visible: boolean; title: string; label?: string; role?: 'alertdialog' | 'dialog'; focusTextEntry?: boolean | 'touch';
  onDismiss: () => void; children: ReactNode; actions: ReactNode;
}) {
  const compact = useSizeClass() === 'compact';
  return (
    <Portal>
      <Dialog variant="alert" visible={visible} onDismiss={onDismiss} focusTextEntry={focusTextEntry} style={{ maxWidth: 440 }}>
        <View role={role} aria-label={label} style={styles.container}>
          <Dialog.ScrollArea style={styles.scrollArea}>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.dialogBody}>
              <Text variant="titleLarge" accessibilityRole="header">{title}</Text>
              {children}
            </ScrollView>
          </Dialog.ScrollArea>
          <View style={[styles.actions, compact && styles.actionsCompact]}>{actions}</View>
        </View>
      </Dialog>
    </Portal>
  );
}

const styles = StyleSheet.create({
  container: { flexShrink: 1, minHeight: 0 },
  scrollArea: { minHeight: 0, paddingHorizontal: 0, marginBottom: 0 },
  dialogBody: { paddingHorizontal: spacing.xl, gap: spacing.md },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.md, paddingHorizontal: spacing.xl, paddingVertical: spacing.lg },
  actionsCompact: { flexDirection: 'column', alignItems: 'stretch' },
});

export const dialogFrameStyles = StyleSheet.create({
  // The two buttons of a panel the same length (user's request, 27 November); in the phone column they stay full width.
  equal: { flex: 1 },
});
