import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  Alert,
} from 'react-native';

import Button from '../components/Button';
import Input from '../components/Input';
import Banner from '../components/Banner';
import { colors, typography, spacing, borderRadius, shadows } from '../styles/theme';
import { useAuth } from '../contexts/AuthContext';
import { logger } from '../observability';

interface OnboardingData {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  carRegistration: string;
  notificationsEnabled: boolean;
}

const OnboardingScreen: React.FC = () => {
  const [step, setStep] = useState(1);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [data, setData] = useState<OnboardingData>({
    firstName: '',
    lastName: '',
    email: '',
    password: '',
    carRegistration: '',
    notificationsEnabled: true,
  });
  const { signUp } = useAuth();

  const validateStep = () => {
    switch (step) {
      case 1:
        if (!data.firstName.trim()) {
          Alert.alert('Required', 'Please enter your first name');
          return false;
        }
        if (!data.lastName.trim()) {
          Alert.alert('Required', 'Please enter your last name');
          return false;
        }
        return true;
      case 2: {
        if (!data.email.trim()) {
          Alert.alert('Required', 'Please enter your email');
          return false;
        }
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(data.email.trim().toLowerCase())) {
          Alert.alert('Invalid Email', 'Please enter a valid email address');
          return false;
        }
        if (!data.password.trim() || data.password.length < 8) {
          Alert.alert('Weak Password', 'Password must be at least 8 characters long');
          return false;
        }
        return true;
      }
      case 3:
        if (!data.carRegistration.trim()) {
          Alert.alert('Required', 'Please enter your car registration');
          return false;
        }
        return true;
      default:
        return true;
    }
  };

  const handleNext = async () => {
    if (!validateStep()) {
      return;
    }

    if (step < 4) {
      setStep(step + 1);
      return;
    }

    await handleComplete();
  };

  const handleBack = () => {
    if (step > 1) {
      setStep(step - 1);
    }
  };

  const handleComplete = async () => {
    setIsSubmitting(true);
    try {
      await signUp({
        email: data.email.trim().toLowerCase(),
        password: data.password,
        firstName: data.firstName.trim(),
        lastName: data.lastName.trim(),
        carRegistration: data.carRegistration.trim().toUpperCase(),
        notificationsEnabled: data.notificationsEnabled,
      });

      Alert.alert(
        'Welcome!',
        'Your account has been created. You can now start earning tyres!',
        [{ text: 'Continue' }],
      );
    } catch (error) {
      const capturedError =
        error instanceof Error ? error : new Error('Something went wrong creating your account.');

      logger.error('Sign-up failed', {
        category: 'auth',
        action: 'signUpUI',
        error: capturedError,
        context: {
          email: data.email.trim().toLowerCase(),
        },
        tags: {
          feature: 'auth',
        },
      });

      const message = capturedError.message;
      Alert.alert('Sign-up failed', message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderStep = () => {
    switch (step) {
      case 1:
        return (
          <View style={styles.stepContainer}>
            <Text style={styles.stepTitle}>Let&apos;s get to know you</Text>
            <Text style={styles.stepDescription}>
              We&apos;ll use this information to personalize your experience
            </Text>
            <Input
              label="First Name"
              placeholder="Enter your first name"
              value={data.firstName}
              onChangeText={(firstName) => setData({ ...data, firstName })}
              autoFocus
            />
            <Input
              label="Last Name"
              placeholder="Enter your last name"
              value={data.lastName}
              onChangeText={(lastName) => setData({ ...data, lastName })}
            />
          </View>
        );

      case 2:
        return (
          <View style={styles.stepContainer}>
            <Text style={styles.stepTitle}>What&apos;s your email?</Text>
            <Text style={styles.stepDescription}>
              We&apos;ll send you updates about your tyres and rewards
            </Text>
            <Input
              label="Email Address"
              placeholder="Enter your email"
              value={data.email}
              onChangeText={(email) => setData({ ...data, email })}
              keyboardType="email-address"
              autoFocus
            />
            <Input
              label="Password"
              placeholder="Create a secure password"
              value={data.password}
              onChangeText={(password) => setData({ ...data, password })}
              secureTextEntry
              helperText="Minimum 8 characters"
            />
          </View>
        );

      case 3:
        return (
          <View style={styles.stepContainer}>
            <Text style={styles.stepTitle}>What&apos;s your car registration?</Text>
            <Text style={styles.stepDescription}>
              This helps us track your service history and tyres
            </Text>
            <Input
              label="Car Registration"
              placeholder="e.g., AB12 CDE"
              value={data.carRegistration}
              onChangeText={(carRegistration) => setData({ ...data, carRegistration })}
              autoCapitalize="characters"
              autoFocus
            />
          </View>
        );

      case 4:
        return (
          <View style={styles.stepContainer}>
            <Text style={styles.stepTitle}>Our goal is to keep you driving safely, and for less money.</Text>
            <Text style={styles.stepDescription}>
              We won&apos;t bombard you.
            </Text>
            <View style={styles.notificationCard}>
              <Text style={styles.notificationTitle}>🔔 Enable Notifications</Text>
              <Text style={styles.notificationText}>
                • Tyre earning alerts{'\n'}
                • Reward redemption updates{'\n'}
                • Special offers and discounts{'\n'}
                • Service reminders
              </Text>
              <View style={styles.notificationButtons}>
                <Button
                  title="Enable Notifications"
                  onPress={() => setData({ ...data, notificationsEnabled: true })}
                  variant={data.notificationsEnabled ? 'primary' : 'secondary'}
                  style={styles.notificationButton}
                />
                <Button
                  title="Maybe Later"
                  onPress={() => setData({ ...data, notificationsEnabled: false })}
                  variant={!data.notificationsEnabled ? 'primary' : 'secondary'}
                  style={styles.notificationButton}
                />
              </View>
            </View>
          </View>
        );

      default:
        return null;
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <Banner currentStep={step} totalSteps={4} />

      {/* Content */}
      <View style={styles.content}>
        {renderStep()}
      </View>

      {/* Navigation */}
      <View style={styles.navigation}>
        {step > 1 && (
          <Button
            title="Back"
            onPress={handleBack}
            variant="secondary"
            style={styles.navButton}
          />
        )}
        <Button
          title={step === 4 ? (isSubmitting ? 'Creating account...' : 'Complete Setup') : 'Next'}
          onPress={handleNext}
          variant="primary"
          style={styles.nextButton}
          disabled={isSubmitting}
        />
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.white,
  },
  content: {
    flex: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xl,
  },
  stepContainer: {
    flex: 1,
    justifyContent: 'center',
  },
  stepTitle: {
    fontSize: typography.fontSize['3xl'],
    fontWeight: typography.fontWeight.bold,
    color: colors.textPrimary,
    marginBottom: spacing.md,
    textAlign: 'center',
  },
  stepDescription: {
    fontSize: typography.fontSize.lg,
    color: colors.textSecondary,
    marginBottom: spacing.xl,
    textAlign: 'center',
    lineHeight: 24,
  },
  notificationCard: {
    backgroundColor: colors.backgroundTertiary,
    padding: spacing.lg,
    borderRadius: borderRadius.lg,
    alignItems: 'center',
    ...shadows.sm,
  },
  notificationTitle: {
    fontSize: typography.fontSize.xl,
    fontWeight: typography.fontWeight.bold,
    color: colors.textPrimary,
    marginBottom: spacing.md,
  },
  notificationText: {
    fontSize: typography.fontSize.base,
    color: colors.textSecondary,
    marginBottom: spacing.lg,
    lineHeight: 22,
  },
  notificationButtons: {
    width: '100%',
  },
  notificationButton: {
    marginBottom: spacing.sm,
  },
  navigation: {
    flexDirection: 'row',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.lg,
    backgroundColor: colors.white,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  navButton: {
    flex: 1,
    marginHorizontal: spacing.xs,
  },
  nextButton: {
    flex: 1,
    marginHorizontal: spacing.xs,
    marginLeft: spacing.sm,
  },
});

export default OnboardingScreen;