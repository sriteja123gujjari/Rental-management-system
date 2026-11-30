import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';

WebBrowser.maybeCompleteAuthSession();

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
  throw new Error('Missing EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_ANON_KEY in mobile/.env');
}

export const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

export const api = {
  // --- AUTH ---
  async register(userData: { name: string; email: string; password: string; familyId: string }) {
    const { data, error } = await supabase.auth.signUp({
      email: userData.email,
      password: userData.password,
      options: {
        data: {
          full_name: userData.name,
          family_id: userData.familyId,
        },
      },
    });
    if (error) throw error;
    return data;
  },

  async login(credentials: { email: string; password: string }) {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: credentials.email,
      password: credentials.password,
    });
    if (error) throw error;
    return data.user;
  },

  async logout() {
    await supabase.auth.signOut();
  },

  // --- GOOGLE OAUTH (Mobile Deep Link Flow) ---
  async signInWithGoogle() {
    const redirectTo = Linking.createURL('auth/callback');
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo,
        skipBrowserRedirect: true,
      },
    });
    if (error) throw error;
    if (!data?.url) throw new Error('No OAuth URL returned from Supabase');

    const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);

    if (result.type === 'success' && result.url) {
      const parsed = new URL(result.url);
      // Handle hash fragment tokens (#access_token=...&refresh_token=...)
      const hashParams = new URLSearchParams(parsed.hash.replace(/^#/, ''));
      const accessToken = hashParams.get('access_token');
      const refreshToken = hashParams.get('refresh_token');

      if (accessToken && refreshToken) {
        const { error: sessionError } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
        if (sessionError) throw sessionError;
        return;
      }

      // Handle PKCE code (?code=...)
      const code = parsed.searchParams.get('code');
      if (code) {
        const { error: codeError } = await supabase.auth.exchangeCodeForSession(code);
        if (codeError) throw codeError;
      }
    }
  },

  // --- DATA FETCHING ---
  async fetchMonthData(month: string, familyId: string) {
    const [recordsRes, expensesRes, shopsRes] = await Promise.all([
      supabase.from('rent_records').select('*').eq('month', month).eq('family_id', familyId),
      supabase.from('expenses').select('*').eq('month', month).eq('family_id', familyId),
      supabase.from('shops').select('*').eq('month', month).eq('family_id', familyId),
    ]);

    return {
      shops: shopsRes.data || [],
      rentRecords: recordsRes.data || [],
      expenses: expensesRes.data || [],
    };
  },

  async fetchArrears(currentMonth: string, familyId: string) {
    try {
      const { data: pastShops } = await supabase
        .from('shops')
        .select('*')
        .eq('family_id', familyId)
        .lt('month', currentMonth);
      const { data: pastPayments } = await supabase
        .from('rent_records')
        .select('*')
        .eq('family_id', familyId)
        .lt('month', currentMonth);

      if (!pastShops || !pastPayments) return {};

      const arrearsMap: Record<string, number> = {};
      pastShops.forEach((shop) => {
        if (!arrearsMap[shop.name]) arrearsMap[shop.name] = 0;
        arrearsMap[shop.name] += Number(shop.base_rent);
      });

      pastPayments.forEach((payment) => {
        const shop = pastShops.find((s) => s.id === payment.shop_id);
        if (shop) arrearsMap[shop.name] -= Number(payment.amount_paid);
      });

      return arrearsMap;
    } catch {
      return {};
    }
  },

  // --- ACTIONS ---
  async toggleRent(month: string, shopId: string, amount: number, collector: string, familyId: string) {
    const { data: existing } = await supabase
      .from('rent_records')
      .select('*')
      .eq('month', month)
      .eq('shop_id', shopId)
      .eq('family_id', familyId)
      .single();

    if (amount <= 0 && existing) {
      await supabase.from('rent_records').delete().eq('id', existing.id);
    } else if (existing) {
      await supabase
        .from('rent_records')
        .update({ amount_paid: amount, collected_by: collector })
        .eq('id', existing.id);
    } else {
      await supabase.from('rent_records').insert([
        {
          month,
          shop_id: shopId,
          amount_paid: amount,
          collected_by: collector,
          status: 'Paid',
          family_id: familyId,
        },
      ]);
    }

    const { data } = await supabase
      .from('rent_records')
      .select('*')
      .eq('month', month)
      .eq('family_id', familyId);
    return { rentRecords: data || [] };
  },

  async addShop(month: string, shop: { name: string; baseRent: number }, familyId: string) {
    const { data: existing } = await supabase
      .from('shops')
      .select('id')
      .eq('month', month)
      .eq('name', shop.name)
      .eq('family_id', familyId)
      .maybeSingle();

    if (existing) {
      return;
    }
    await supabase.from('shops').insert([
      { month, name: shop.name, base_rent: shop.baseRent, family_id: familyId },
    ]);
  },

  async deleteShop(month: string, id: string, familyId: string) {
    await supabase.from('shops').delete().eq('month', month).eq('id', id).eq('family_id', familyId);
  },

  async addExpense(
    month: string,
    expense: { description: string; amount: number; paidBy: string },
    familyId: string
  ) {
    await supabase.from('expenses').insert([
      {
        month,
        description: expense.description,
        amount: expense.amount,
        paid_by: expense.paidBy,
        family_id: familyId,
      },
    ]);
  },

  async deleteExpense(month: string, id: string, familyId: string) {
    await supabase.from('expenses').delete().eq('month', month).eq('id', id).eq('family_id', familyId);
  },

  // --- SETTLE UP ---
  async settleUp(month: string, familyId: string) {
    await supabase
      .from('rent_records')
      .update({ is_settled: true })
      .eq('month', month)
      .eq('family_id', familyId);
    await supabase
      .from('expenses')
      .update({ is_settled: true })
      .eq('month', month)
      .eq('family_id', familyId);
  },

  // --- UPDATE SHOP ---
  async updateShop(
    month: string,
    shopId: string,
    shop: { name: string; baseRent: number },
    familyId: string
  ) {
    await supabase
      .from('shops')
      .update({ name: shop.name, base_rent: shop.baseRent })
      .eq('id', shopId)
      .eq('month', month)
      .eq('family_id', familyId);
  },

  // --- USER PREFERENCES ---
  async getUserSetup(userId: string, familyId: string) {
    const { data, error } = await supabase
      .from('user_preferences')
      .select('*')
      .eq('user_id', userId)
      .eq('family_id', familyId)
      .single();

    if (error && error.code !== 'PGRST116') {
      console.error('getUserSetup error:', error);
    }

    return data || null;
  },

  async saveUserSetup(
    userId: string,
    familyId: string,
    prefs: {
      members: string[];
      predefinedExpenses: string[];
      setupComplete: boolean;
      memberUpiIds?: Record<string, string>;
    }
  ) {
    const { error } = await supabase.from('user_preferences').upsert(
      {
        user_id: userId,
        family_id: familyId,
        members: prefs.members,
        predefined_expenses: prefs.predefinedExpenses,
        setup_complete: prefs.setupComplete,
        member_upi_ids: prefs.memberUpiIds ?? {},
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,family_id' }
    );

    if (error) {
      console.error('saveUserSetup error:', error);
      throw error;
    }
  },

  async getMemberUpiIds(familyId: string): Promise<Record<string, string>> {
    const { data, error } = await supabase
      .from('user_preferences')
      .select('member_upi_ids')
      .eq('family_id', familyId);

    if (error) {
      console.error('getMemberUpiIds error:', error);
      return {};
    }

    const merged: Record<string, string> = {};
    (data || []).forEach((row) => {
      if (row.member_upi_ids && typeof row.member_upi_ids === 'object') {
        Object.assign(merged, row.member_upi_ids);
      }
    });
    return merged;
  },

  async saveUserUpiId(userId: string, familyId: string, memberName: string, upiId: string) {
    const existing = await this.getMemberUpiIds(familyId);
    const updatedMap = { ...existing, [memberName]: upiId };

    const { error } = await supabase.from('user_preferences').upsert(
      {
        user_id: userId,
        family_id: familyId,
        upi_id: upiId,
        member_upi_ids: updatedMap,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,family_id' }
    );

    if (error) {
      console.error('saveUserUpiId error:', error);
      throw error;
    }
    return updatedMap;
  },

  async checkExistingFamilyData(familyId: string) {
    const { count, error } = await supabase
      .from('shops')
      .select('id', { count: 'exact', head: true })
      .eq('family_id', familyId);

    if (error) {
      console.error('checkExistingFamilyData error:', error);
      return false;
    }
    return count !== null && count > 0;
  },

  async getLatestShops(familyId: string, excludeMonth?: string) {
    let query = supabase
      .from('shops')
      .select('month')
      .eq('family_id', familyId)
      .order('month', { ascending: false })
      .limit(1);

    if (excludeMonth) {
      query = query.neq('month', excludeMonth);
    }

    const { data: latestRecords, error: err1 } = await query;

    if (err1 || !latestRecords || latestRecords.length === 0) {
      if (err1) console.error('Error fetching latest shop month:', err1);
      return [];
    }

    const latestMonth = latestRecords[0].month;

    const { data: shops, error: err2 } = await supabase
      .from('shops')
      .select('*')
      .eq('month', latestMonth)
      .eq('family_id', familyId);

    if (err2) {
      console.error('Error fetching shops for latest month:', err2);
      return [];
    }

    return shops || [];
  },
};

