import type { Json } from "./types";

export type TransactionMetadata = {
  addedByAdmin?: boolean;
} & {
  [key: string]: Json | undefined;
};

export interface TyreTransaction {
  id: string;
  userId: string;
  amount: number;
  type: "earned" | "redeemed";
  description: string;
  createdAt: string;
  metadata?: TransactionMetadata;
}

export interface User {
  id: string;
  email: string;
  name: string;
  firstName: string;
  lastName: string;
  carRegistration: string;
  tyres: number;
  createdAt: string;
  updatedAt: string;
  notificationsEnabled: boolean;
}

export interface UserStats {
  totalUsers: number;
  activeUsers: number;
  totalTyresEarned: number;
  totalTyresRedeemed: number;
  averageTyresPerUser: number;
}
