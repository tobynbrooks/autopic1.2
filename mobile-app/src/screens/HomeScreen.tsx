import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  TouchableOpacity,
  Alert,
  RefreshControl,
} from 'react-native';

import { useFocusEffect } from '@react-navigation/native';

import TyreProgressBar from '../components/TyreProgressBar';
import ContactUs from '../components/ContactUs';
import { colors, typography, spacing, borderRadius, layout } from '../styles/theme';
import { formatTyres, REDEMPTION_TIERS } from '../utils/tyreCalculator';
import { useAuth } from '../contexts/AuthContext';
import { logger } from '../observability';


const HomeScreen: React.FC = () => {
  const { user, loading, refreshProfile } = useAuth();
  const [currentTyres, setCurrentTyres] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    setCurrentTyres(user?.tyres ?? 0);
  }, [user?.tyres]);

  useFocusEffect(
    useCallback(() => {
      let isActive = true;

      const runRefresh = async () => {
        try {
          await refreshProfile();
        } catch (error) {
          if (!isActive) {
            return;
          }
          const capturedError =
            error instanceof Error ? error : new Error('Failed to refresh profile.');

          logger.error('Auto profile refresh failed', {
            category: 'auth',
            action: 'refreshProfileAuto',
            error: capturedError,
            context: {
              trigger: 'focus',
            },
            tags: {
              feature: 'auth',
            },
          });
        }
      };

      runRefresh();

      return () => {
        isActive = false;
      };
    }, [refreshProfile]),
  );

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refreshProfile();
    } catch (error) {
      const capturedError =
        error instanceof Error ? error : new Error('Failed to refresh profile.');

      logger.error('Manual profile refresh failed', {
        category: 'auth',
        action: 'refreshProfileManual',
        error: capturedError,
        context: {
          trigger: 'pull-to-refresh',
        },
        tags: {
          feature: 'auth',
        },
      });

      Alert.alert(
        'Refresh failed',
        'We could not update your profile right now. Please try again shortly.',
      );
    } finally {
      setRefreshing(false);
    }
  }, [refreshProfile]);

  const welcomeName = useMemo(() => {
    if (!user) {
      return 'there';
    }
    if (user.firstName) {
      return user.firstName;
    }
    if (user.name) {
      return user.name.split(' ')[0];
    }
    return user.email;
  }, [user]);

  const getWelcomeMessage = () => {
    if (loading) {
      return 'Welcome to Tyre Rewards';
    }

    if (!user) return 'Welcome back! Ready to earn more tyres?';

    if (user.createdAt) {
      const created = new Date(user.createdAt).getTime();
      const hoursSinceCreation = (Date.now() - created) / (1000 * 60 * 60);
      if (hoursSinceCreation < 24) {
        return `Welcome, ${welcomeName}! Let's explore your rewards.`;
      }
    }

    return `Welcome back, ${welcomeName}! You're on track for great rewards.`;
  };

  const handleRedemption = (tier: (typeof REDEMPTION_TIERS)[number]) => {
    if (currentTyres >= tier.tyres) {
      Alert.alert(
        'Redeem Tyres',
        `Redeem ${formatTyres(tier.tyres)} for:\n${tier.description}`,
        [
          {
            text: 'Redeem',
            onPress: () => {
              setCurrentTyres((prev) => Math.max(0, prev - tier.tyres));
              Alert.alert('Success!', `${tier.description} applied to your account!`);
            },
          },
          { text: 'Cancel', style: 'cancel' },
        ],
      );
    }

    Alert.alert(
      'Insufficient Tyres',
      `You need ${tier.tyres - currentTyres} more tyres for this reward.`,
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Fixed Header */}
      <View style={styles.header}>
        <Text style={styles.welcomeText}>{getWelcomeMessage()}</Text>
        <Text style={styles.subHeadingText}>You&apos;ve been collecting like a pro</Text>
      </View>

      <ScrollView
        style={styles.scrollView}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
        }
      >
        {/* Progress Bar Component */}
        <View style={styles.section}>
          <TyreProgressBar currentTyres={currentTyres} />
        </View>

        {/* Contact Us Section */}
        <View style={styles.section}>
          <ContactUs onPress={() => {}} />
        </View>

        {/* Available Redemptions */}
        <View style={styles.redemptionsCard}>
          <Text style={styles.sectionTitle}>Redemption Tiers</Text>
          {REDEMPTION_TIERS.map((tier, index) => (
            <TouchableOpacity
              key={tier.tyres}
              style={[
                styles.tierRow,
                currentTyres >= tier.tyres ? styles.tierAvailable : styles.tierLocked,
                index === REDEMPTION_TIERS.length - 1 && styles.lastTierRow
              ]}
              onPress={() => handleRedemption(tier)}
            >
              <View style={styles.tierLeft}>
                <Text style={styles.tierTyres}>{formatTyres(tier.tyres)}</Text>
                <Text style={styles.tierDescription}>{tier.description}</Text>
              </View>
              <View style={styles.tierRight}>
                {currentTyres >= tier.tyres ? (
                  <Text style={styles.tierAvailableText}>Available</Text>
                ) : (
                  <Text style={styles.tierLockedText}>
                    Need {tier.tyres - currentTyres}
                  </Text>
                )}
              </View>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.backgroundSecondary,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingTop: spacing.lg,
    paddingBottom: spacing.xl,
  },
  // Use theme layout utilities for consistent spacing
  section: {
    ...layout.section,
  },
  header: {
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xl,
    paddingBottom: spacing.xl,
  },
  welcomeText: {
    fontSize: typography.fontSize['2xl'],
    fontWeight: typography.fontWeight.bold,
    color: colors.white,
    textAlign: 'center',
    marginBottom: spacing.sm,
  },
  subHeadingText: {
    fontSize: typography.fontSize.lg,
    fontWeight: typography.fontWeight.medium,
    color: colors.textOnPrimary,
    textAlign: 'center',
    opacity: 0.9,
  },
  sectionTitle: {
    fontSize: typography.fontSize.xl,
    fontWeight: typography.fontWeight.bold,
    color: colors.textPrimary,
    marginBottom: spacing.lg,
  },
  // Use theme card layout for the redemptions card
  redemptionsCard: {
    ...layout.card,
    ...layout.section,
  },
  tierRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: spacing.md,
    borderRadius: borderRadius.lg,
    marginBottom: spacing.md,
    minHeight: 72,
  },
  tierAvailable: {
    backgroundColor: colors.success + '10',
    borderWidth: 2,
    borderColor: colors.success,
  },
  tierLocked: {
    backgroundColor: colors.gray50,
    borderWidth: 1,
    borderColor: colors.gray200,
  },
  tierLeft: {
    flex: 1,
    paddingRight: spacing.md,
  },
  tierTyres: {
    fontSize: typography.fontSize.lg,
    fontWeight: typography.fontWeight.bold,
    color: colors.textPrimary,
    marginBottom: spacing.xs,
  },
  tierDescription: {
    fontSize: typography.fontSize.base,
    color: colors.textSecondary,
    lineHeight: typography.lineHeight.normal * typography.fontSize.base,
  },
  tierRight: {
    alignItems: 'flex-end',
    minWidth: 80,
  },
  tierAvailableText: {
    fontSize: typography.fontSize.sm,
    color: colors.success,
    fontWeight: typography.fontWeight.semiBold,
    backgroundColor: colors.success + '20',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: borderRadius.sm,
  },
  tierLockedText: {
    fontSize: typography.fontSize.sm,
    color: colors.textTertiary,
    fontWeight: typography.fontWeight.medium,
  },
  lastTierRow: {
    marginBottom: 0,
  },
});

export default HomeScreen;