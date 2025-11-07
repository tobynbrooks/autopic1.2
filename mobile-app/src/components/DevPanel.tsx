import React, { useMemo } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Platform,
} from 'react-native';

import { colors, spacing, borderRadius, shadows, typography } from '../styles/theme';
import {
  useDevPanelActions,
  useDevPanelControls,
} from '../hooks/useDevPanel';
import type { DevPanelAction } from '../hooks/useDevPanel';

const GROUP_DEFAULT_LABEL = 'General';

const DevPanel: React.FC = () => {
  const actions = useDevPanelActions();
  const { visible, closePanel, togglePanel } = useDevPanelControls();

  const groupedActions = useMemo(() => {
    const map = new Map<string, DevPanelAction[]>();

    actions.forEach(action => {
      const key = action.group ?? GROUP_DEFAULT_LABEL;
      const list = map.get(key) ?? [];
      list.push(action);
      map.set(key, list);
    });

    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [actions]);

  if (!__DEV__ || actions.length === 0) {
    return null;
  }

  const handleActionPress = (action: DevPanelAction) => {
    try {
      const result = action.run();
      if (result && typeof (result as Promise<unknown>).then === 'function') {
        void (result as Promise<unknown>)
          .catch(error => {
            console.error('[DevPanel] action failed', error);
          })
          .finally(() => {
            closePanel();
          });
      } else {
        closePanel();
      }
    } catch (error) {
      console.error('[DevPanel] action threw synchronously', error);
      closePanel();
    }
  };

  if (!__DEV__ || actions.length === 0) {
    return null;
  }

  return (
    <>
      <View pointerEvents="box-none" style={styles.fabContainer}>
        <TouchableOpacity
          onPress={togglePanel}
          activeOpacity={0.85}
          style={[styles.fab, visible && styles.fabActive]}
          accessibilityLabel={visible ? 'Close developer panel' : 'Open developer panel'}
          accessibilityHint="Opens developer diagnostic actions"
        >
          <Text style={styles.fabLabel}>{visible ? 'CLOSE' : 'DEV'}</Text>
        </TouchableOpacity>
      </View>

      <Modal
        visible={visible}
        animationType="slide"
        transparent
        onRequestClose={closePanel}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Developer Panel {process.env.EXPO_PUBLIC_SENTRY_DSN}</Text>
              <TouchableOpacity onPress={closePanel} style={styles.closeButton}>
                <Text style={styles.closeText}>Close</Text>
              </TouchableOpacity>
            </View>

            <ScrollView
              contentContainerStyle={styles.actionsContainer}
              showsVerticalScrollIndicator={false}
            >
              {groupedActions.map(([group, groupActions]) => (
                <View key={group} style={styles.groupCard}>
                  <Text style={styles.groupTitle}>{group}</Text>
                  {groupActions.map(action => (
                    <TouchableOpacity
                      key={action.id}
                      style={styles.actionButton}
                      onPress={() => handleActionPress(action)}
                      activeOpacity={0.85}
                    >
                      <Text style={styles.actionLabel}>{action.label}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
};

const styles = StyleSheet.create({
  fabContainer: {
    position: 'absolute',
    right: spacing.md,
    bottom: spacing.md + (Platform.OS === 'ios' ? 20 : 0),
  },
  fab: {
    backgroundColor: colors.primary,
    borderRadius: borderRadius.full ?? 999,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.lg,
    ...shadows.lg,
  },
  fabActive: {
    backgroundColor: colors.primaryDark,
  },
  fabLabel: {
    color: colors.white,
    fontWeight: typography.fontWeight.bold,
    letterSpacing: 1,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: colors.white,
    borderTopLeftRadius: borderRadius.xl,
    borderTopRightRadius: borderRadius.xl,
    maxHeight: '80%',
    paddingBottom: spacing.xl,
    ...shadows.lg,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  modalTitle: {
    fontSize: typography.fontSize.xl,
    fontWeight: typography.fontWeight.bold,
    color: colors.textPrimary,
  },
  closeButton: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
  },
  closeText: {
    color: colors.primary,
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.medium,
  },
  actionsContainer: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.lg,
  },
  groupCard: {
    backgroundColor: colors.backgroundSecondary,
    borderRadius: borderRadius.lg,
    padding: spacing.lg,
    marginTop: spacing.md,
    ...shadows.md,
  },
  groupTitle: {
    fontSize: typography.fontSize.lg,
    fontWeight: typography.fontWeight.semiBold,
    color: colors.textPrimary,
    marginBottom: spacing.md,
  },
  actionButton: {
    backgroundColor: colors.white,
    borderRadius: borderRadius.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  actionLabel: {
    fontSize: typography.fontSize.base,
    color: colors.textPrimary,
    fontWeight: typography.fontWeight.medium,
  },
});

export default DevPanel;
