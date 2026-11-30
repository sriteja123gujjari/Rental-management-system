export interface MemberUpiIds {
  [memberName: string]: string;
}

export interface Shop {
  id: string;
  name: string;
  base_rent: number;
  month?: string;
  family_id?: string;
}

export interface RentRecord {
  id?: string;
  shop_id: string;
  amount_paid: number;
  collected_by: string;
  status: string;
  is_settled?: boolean;
  month?: string;
  family_id?: string;
}

export interface Expense {
  id: string;
  description: string;
  amount: number;
  paid_by: string;
  is_settled?: boolean;
  created_at?: string;
  date?: string;
}

export interface SettlementItem {
  member: string;
  holding: number;
  balance: number;
}

export interface TransactionItem {
  from: string;
  to: string;
  amount: number;
}

export interface MonthlyDataSummary {
  received: number;
  totalExpenses: number;
  net: number;
  split: number;
  settlements: SettlementItem[];
  transactions: TransactionItem[];
}

