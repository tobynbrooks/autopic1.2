import type { User, TyreTransaction } from '../../../shared/domain-types';

export type {
  User,
  TyreTransaction,
  TransactionMetadata,
  UserStats,
} from '../../../shared/domain-types';

export interface RewardTier {
  id: string;
  name: string;
  requiredTyres: number;
  description: string;
  benefits: string[];
}


// Onboarding types
export interface OnboardingData {
  name: string;
  email: string;
  carRegistration: string;
  notificationsEnabled: boolean;
}

// Navigation types
export type RootStackParamList = {
  Onboarding: undefined;
  Main: undefined;
  Login: undefined;
};

export type MainTabParamList = {
  Home: undefined;
  Rewards: undefined;
  Profile: undefined;
};

// API response types
export interface ApiResponse<T> {
  data: T;
  success: boolean;
  error?: string;
}