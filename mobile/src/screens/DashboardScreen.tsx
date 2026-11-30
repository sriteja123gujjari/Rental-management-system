import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Modal,
  ActivityIndicator,
  RefreshControl,
  Alert,
  Linking,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import QRCode from 'react-native-qrcode-svg';
import {
  Building2,
  Receipt,
  Wallet,
  Users,
  Plus,
  Trash2,
  ChevronLeft,
  ChevronRight,
  TrendingUp,
  CreditCard,
  ArrowRightLeft,
  UserCircle,
  Save,
  AlertCircle,
  Pencil,
  X,
  LogOut,
  Share2,
  List,
  CheckCircle2,
  Check,
  Smartphone,
  AlertTriangle,
  QrCode,
  ExternalLink,
} from 'lucide-react-native';
import { api } from '../services/api';
import { generateAndSharePDF } from '../services/pdf';
import { Shop, RentRecord, Expense, MonthlyDataSummary } from '../types';
import { formatCurrency } from '../utils/format';
import { colors, cardShadow, softShadow } from '../theme';

interface DashboardScreenProps {
  user: any;
  onLogout: () => void;
  userMembers: string[];
  predefinedExpenses: string[];
  familyId: string;
}

export const DashboardScreen: React.FC<DashboardScreenProps> = ({
  user,
  onLogout,
  userMembers,
  predefinedExpenses,
  familyId,
}) => {
  const MEMBERS = userMembers;
  const PREDEFINED_EXPENSES = predefinedExpenses;

  // Data states
  const [shops, setShops] = useState<Shop[]>([]);
  const [records, setRecords] = useState<RentRecord[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [currentMonth, setCurrentMonth] = useState(new Date().toISOString().slice(0, 7));
  const [arrears, setArrears] = useState<Record<string, number>>({});
  const [hasAnyShops, setHasAnyShops] = useState(false);

  // UPI states
  const [memberUpiIds, setMemberUpiIds] = useState<Record<string, string>>({});
  const [editingUpiMember, setEditingUpiMember] = useState<string | null>(null);
  const [upiEditValue, setUpiEditValue] = useState('');
  const [savingUpi, setSavingUpi] = useState(false);
  const [expandedQr, setExpandedQr] = useState<number | null>(null);

  // Shop form states
  const [newShopName, setNewShopName] = useState('');
  const [newShopRent, setNewShopRent] = useState('');
  const [editingShopId, setEditingShopId] = useState<string | null>(null);

  // Expense form states
  const [newExpenseDesc, setNewExpenseDesc] = useState('');
  const [newExpenseAmount, setNewExpenseAmount] = useState('');
  const [newExpensePayer, setNewExpensePayer] = useState(MEMBERS[0] || '');
  const [isCustomExpense, setIsCustomExpense] = useState(false);
  const [categoryPickerOpen, setCategoryPickerOpen] = useState(false);
  const [payerPickerOpen, setPayerPickerOpen] = useState(false);

  // Payment modal states
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [selectedShop, setSelectedShop] = useState<Shop | null>(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentCollector, setPaymentCollector] = useState(MEMBERS[0] || '');

  // Loading states
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [processingId, setProcessingId] = useState<string | null>(null);

  const refreshData = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const hasShops = await api.checkExistingFamilyData(familyId);
        setHasAnyShops(hasShops);

        const data = await api.fetchMonthData(currentMonth, familyId);
        setShops(data.shops || []);
        setRecords(data.rentRecords || []);
        setExpenses(data.expenses || []);

        const arrearsData = await api.fetchArrears(currentMonth, familyId);
        setArrears(arrearsData);
      } catch (err) {
        console.error('Failed to load data:', err);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [currentMonth, familyId]
  );

  useEffect(() => {
    api
      .getMemberUpiIds(familyId)
      .then(setMemberUpiIds)
      .catch(() => {});
  }, [familyId]);

  useEffect(() => {
    refreshData(false);
  }, [refreshData]);

  // Calculations
  const monthlyData: MonthlyDataSummary = useMemo(() => {
    const totalReceived = records
      .filter((r) => r.status === 'Paid')
      .reduce((sum, r) => sum + Number(r.amount_paid || 0), 0);

    const totalExpensesAmount = expenses.reduce((sum, e) => sum + Number(e.amount || 0), 0);
    const net = totalReceived - totalExpensesAmount;
    const share = MEMBERS.length > 0 ? net / MEMBERS.length : 0;

    const activeRecords = records.filter((r) => !r.is_settled);
    const activeExpenses = expenses.filter((e) => !e.is_settled);

    const activeReceived = activeRecords
      .filter((r) => r.status === 'Paid')
      .reduce((sum, r) => sum + Number(r.amount_paid || 0), 0);
    const activeExpenseTotal = activeExpenses.reduce((sum, e) => sum + Number(e.amount || 0), 0);
    const activeNet = activeReceived - activeExpenseTotal;
    const activeSplit = MEMBERS.length > 0 ? activeNet / MEMBERS.length : 0;

    const memberBalances: Record<string, number> = {};
    MEMBERS.forEach((m) => (memberBalances[m] = 0));

    activeRecords.forEach((r) => {
      if (r.status === 'Paid' && r.collected_by && MEMBERS.includes(r.collected_by)) {
        memberBalances[r.collected_by] += Number(r.amount_paid || 0);
      }
    });

    activeExpenses.forEach((e) => {
      if (e.paid_by && MEMBERS.includes(e.paid_by)) {
        memberBalances[e.paid_by] -= Number(e.amount || 0);
      }
    });

    const settlements = MEMBERS.map((member) => {
      const holding = memberBalances[member];
      const balance = holding - activeSplit;
      return { member, holding, balance };
    });

    const transactions: { from: string; to: string; amount: number }[] = [];
    const debtors = settlements
      .filter((s) => s.balance > 1)
      .sort((a, b) => b.balance - a.balance)
      .map((d) => ({ ...d }));
    const creditors = settlements
      .filter((s) => s.balance < -1)
      .sort((a, b) => a.balance - b.balance)
      .map((c) => ({ ...c }));

    let dIndex = 0;
    let cIndex = 0;

    while (dIndex < debtors.length && cIndex < creditors.length) {
      const debtor = debtors[dIndex];
      const creditor = creditors[cIndex];
      const amount = Math.min(debtor.balance, Math.abs(creditor.balance));
      if (amount > 1) {
        transactions.push({
          from: debtor.member,
          to: creditor.member,
          amount: Math.round(amount),
        });
      }
      debtor.balance -= amount;
      creditor.balance += amount;
      if (debtor.balance < 1) dIndex++;
      if (Math.abs(creditor.balance) < 1) cIndex++;
    }

    return {
      received: totalReceived,
      totalExpenses: totalExpensesAmount,
      net,
      split: share,
      settlements,
      transactions,
    };
  }, [records, expenses, MEMBERS]);

  // Handlers
  const handleSettleUp = async () => {
    setSubmitting(true);
    try {
      await api.settleUp(currentMonth, familyId);
      await refreshData(true);
    } catch (err) {
      console.error('Failed to settle up:', err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenPaymentModal = (
    shop: Shop,
    currentRecord: RentRecord | undefined,
    outstandingBalance: number
  ) => {
    setSelectedShop(shop);
    if (currentRecord) {
      setPaymentAmount(currentRecord.amount_paid.toString());
      setPaymentCollector(currentRecord.collected_by || MEMBERS[0] || '');
    } else {
      setPaymentAmount(outstandingBalance.toString());
      setPaymentCollector(MEMBERS[0] || '');
    }
    setPaymentModalOpen(true);
  };

  const submitPayment = async () => {
    if (!selectedShop || !paymentAmount) return;
    setSubmitting(true);
    try {
      const res = await api.toggleRent(
        currentMonth,
        selectedShop.id,
        Number(paymentAmount),
        paymentCollector,
        familyId
      );
      setRecords(res.rentRecords);
      setPaymentModalOpen(false);
      setSelectedShop(null);
    } catch (err) {
      console.error('Payment failed:', err);
      Alert.alert('Error', 'Failed to save payment.');
    } finally {
      setSubmitting(false);
    }
  };

  const clearPayment = async (shopId: string) => {
    setProcessingId(shopId);
    try {
      const res = await api.toggleRent(currentMonth, shopId, 0, MEMBERS[0] || '', familyId);
      setRecords(res.rentRecords);
    } catch (err) {
      console.error('Clear failed:', err);
    } finally {
      setProcessingId(null);
    }
  };

  const handleSharePdf = async () => {
    try {
      await generateAndSharePDF(shops, records, expenses, currentMonth, monthlyData, familyId);
    } catch (err: any) {
      console.error('PDF share failed:', err);
      Alert.alert('Share Error', err?.message || 'Unable to generate or share PDF.');
    }
  };

  const handleSeedShops = async () => {
    setSubmitting(true);
    try {
      const latestShops = await api.getLatestShops(familyId, currentMonth);
      if (latestShops && latestShops.length > 0) {
        for (const shop of latestShops) {
          await api.addShop(
            currentMonth,
            { name: shop.name, baseRent: shop.base_rent },
            familyId
          );
        }
      }
      await refreshData(true);
    } catch (err) {
      console.error('Failed to seed shops:', err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveShop = async () => {
    if (!newShopName.trim() || !newShopRent.trim()) return;
    setSubmitting(true);
    try {
      if (editingShopId) {
        await api.updateShop(
          currentMonth,
          editingShopId,
          { name: newShopName.trim(), baseRent: Number(newShopRent) },
          familyId
        );
        setEditingShopId(null);
      } else {
        await api.addShop(
          currentMonth,
          { name: newShopName.trim(), baseRent: Number(newShopRent) },
          familyId
        );
      }
      setNewShopName('');
      setNewShopRent('');
      await refreshData(true);
    } catch (err) {
      console.error('Failed to save shop:', err);
    } finally {
      setSubmitting(false);
    }
  };

  const deleteShop = async (id: string) => {
    setProcessingId(id);
    try {
      await api.deleteShop(currentMonth, id, familyId);
      await refreshData(true);
    } finally {
      setProcessingId(null);
    }
  };

  const addExpense = async () => {
    if (!newExpenseDesc.trim() || !newExpenseAmount.trim()) return;
    setSubmitting(true);
    try {
      await api.addExpense(
        currentMonth,
        {
          description: newExpenseDesc.trim(),
          amount: Number(newExpenseAmount),
          paidBy: newExpensePayer,
        },
        familyId
      );
      setNewExpenseDesc('');
      setNewExpenseAmount('');
      setIsCustomExpense(false);
      await refreshData(true);
    } catch (err) {
      console.error('Failed to add expense:', err);
    } finally {
      setSubmitting(false);
    }
  };

  const deleteExpense = async (id: string) => {
    setProcessingId(id);
    try {
      await api.deleteExpense(currentMonth, id, familyId);
      await refreshData(true);
    } finally {
      setProcessingId(null);
    }
  };

  const changeMonth = (delta: number) => {
    const [year, month] = currentMonth.split('-').map(Number);
    setCurrentMonth(new Date(Date.UTC(year, month - 1 + delta, 1)).toISOString().slice(0, 7));
  };

  const openUpiApp = async (upiUri: string) => {
    try {
      const supported = await Linking.canOpenURL(upiUri);
      if (supported) {
        await Linking.openURL(upiUri);
      } else {
        Alert.alert(
          'No UPI App Found',
          'Could not find a UPI app on this device. You can scan the QR code from another device.'
        );
      }
    } catch (err) {
      console.error('UPI launch failed:', err);
    }
  };

  const formattedPeriod = useMemo(() => {
    const [y, m] = currentMonth.split('-').map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString('default', {
      month: 'short',
      year: 'numeric',
    });
  }, [currentMonth]);

  if (loading) {
    return (
      <SafeAreaView style={styles.loadingScreen}>
        <ActivityIndicator size="large" color={colors.indigo600} />
        <Text style={styles.loadingText}>Loading Dashboard...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      {/* HEADER */}
      <View style={styles.header}>
        <View style={styles.headerTopRow}>
          <View style={styles.brandRow}>
            <View style={styles.brandBadge}>
              <Building2 size={20} color={colors.white} />
            </View>
            <View>
              <Text style={styles.brandTitle}>{familyId}'s Rental</Text>
              <Text style={styles.brandSub}>GROUP: {familyId}</Text>
            </View>
          </View>

          <View style={styles.headerActions}>
            <TouchableOpacity onPress={handleSharePdf} style={styles.shareHeaderBtn}>
              <Share2 size={18} color={colors.white} />
              <Text style={styles.shareHeaderText}>Share</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={onLogout} style={styles.logoutBtn}>
              <LogOut size={18} color={colors.slate500} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Period Switcher */}
        <View style={styles.periodBar}>
          <TouchableOpacity onPress={() => changeMonth(-1)} style={[styles.periodArrow, softShadow]}>
            <ChevronLeft size={18} color={colors.slate600} />
          </TouchableOpacity>
          <View style={styles.periodCenter}>
            <Text style={styles.periodLabel}>PERIOD</Text>
            <Text style={styles.periodValue}>{formattedPeriod}</Text>
          </View>
          <TouchableOpacity onPress={() => changeMonth(1)} style={[styles.periodArrow, softShadow]}>
            <ChevronRight size={18} color={colors.slate600} />
          </TouchableOpacity>
        </View>
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={styles.scrollBody}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                refreshData(true);
              }}
              tintColor={colors.indigo600}
            />
          }
        >
          {/* STATS 2x2 GRID */}
          <View style={styles.statsGrid}>
            <StatCard
              title="Received"
              value={monthlyData.received}
              type="success"
              Icon={TrendingUp}
            />
            <StatCard
              title="Expenses"
              value={monthlyData.totalExpenses}
              type="danger"
              Icon={Receipt}
            />
            <StatCard
              title="Net Balance"
              value={monthlyData.net}
              type="primary"
              Icon={Wallet}
            />
            <StatCard
              title={`Share (1/${MEMBERS.length})`}
              value={monthlyData.split}
              type="warning"
              Icon={Users}
            />
          </View>

          {/* SETTLEMENT PLAN (DARK CARD) */}
          <View style={[styles.settlementCard, cardShadow]}>
            <View style={styles.settlementHeader}>
              <View style={styles.settlementTitleRow}>
                <View style={styles.settlementIconBox}>
                  <ArrowRightLeft size={14} color={colors.indigo400} />
                </View>
                <Text style={styles.settlementTitle}>SETTLEMENT PLAN</Text>
              </View>
              {monthlyData.transactions.length > 0 && (
                <TouchableOpacity
                  onPress={handleSettleUp}
                  disabled={submitting}
                  style={styles.settleUpBtn}
                >
                  {submitting ? (
                    <ActivityIndicator size="small" color={colors.white} />
                  ) : (
                    <Check size={14} color={colors.white} strokeWidth={3} />
                  )}
                  <Text style={styles.settleUpText}>Mark All Settled</Text>
                </TouchableOpacity>
              )}
            </View>

            <View style={styles.settlementList}>
              {monthlyData.transactions.length > 0 ? (
                monthlyData.transactions.map((t, idx) => {
                  const upiId = memberUpiIds[t.to] || '';
                  const UPI_LIMIT = 100000;
                  const exceedsLimit = t.amount >= UPI_LIMIT;
                  const [y, m] = currentMonth.split('-').map(Number);
                  const monthLabel = new Date(y, m - 1, 1).toLocaleDateString('en-IN', {
                    month: 'long',
                    year: 'numeric',
                  });
                  const upiNote = encodeURIComponent(`Rent settlement ${monthLabel}`);
                  const upiUri = upiId
                    ? `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(t.to)}&am=${t.amount}&cu=INR&tn=${upiNote}`
                    : '';
                  const isQrOpen = expandedQr === idx;

                  return (
                    <View key={idx} style={styles.txCard}>
                      <View style={styles.txMainRow}>
                        <View style={styles.txPeopleRow}>
                          <View style={styles.fromBadge}>
                            <Text style={styles.fromBadgeText} numberOfLines={1}>
                              {t.from}
                            </Text>
                          </View>
                          <Text style={styles.paysLabel}>PAYS</Text>
                          <View style={styles.toBadge}>
                            <Text style={styles.toBadgeText} numberOfLines={1}>
                              {t.to}
                            </Text>
                          </View>
                        </View>
                        <Text style={styles.txAmount}>₹{formatCurrency(t.amount)}</Text>
                      </View>

                      <View style={styles.txActionArea}>
                        {upiId && !exceedsLimit ? (
                          <View style={styles.upiBtnRow}>
                            <TouchableOpacity
                              onPress={() => setExpandedQr(isQrOpen ? null : idx)}
                              style={styles.qrToggleBtn}
                            >
                              <QrCode size={14} color={colors.white} />
                              <Text style={styles.qrToggleText}>
                                {isQrOpen ? 'Hide QR' : 'Pay via QR'}
                              </Text>
                            </TouchableOpacity>

                            <TouchableOpacity
                              onPress={() => openUpiApp(upiUri)}
                              style={styles.upiAppBtn}
                            >
                              <ExternalLink size={14} color={colors.indigo300} />
                              <Text style={styles.upiAppBtnText}>Open UPI App</Text>
                            </TouchableOpacity>
                          </View>
                        ) : upiId && exceedsLimit ? (
                          <View style={styles.limitWarningBox}>
                            <AlertTriangle size={14} color={colors.amber400} />
                            <Text style={styles.limitWarningText}>
                              Exceeds UPI limit (₹1,00,000) — split the payment or use bank transfer
                            </Text>
                          </View>
                        ) : (
                          <Text style={styles.noUpiText}>
                            Ask {t.to} to add their UPI ID
                          </Text>
                        )}

                        {isQrOpen && upiId && !exceedsLimit && (
                          <View style={styles.qrPanel}>
                            <Text style={styles.qrTitle}>
                              Pay ₹{formatCurrency(t.amount)} to {t.to}
                            </Text>
                            <Text style={styles.qrHint}>
                              Scan this QR with any UPI app or tap below to launch UPI directly.
                            </Text>
                            <TouchableOpacity
                              onPress={() => openUpiApp(upiUri)}
                              activeOpacity={0.9}
                              style={styles.qrWrapper}
                            >
                              <QRCode
                                value={upiUri}
                                size={170}
                                color={colors.slate900}
                                backgroundColor={colors.white}
                              />
                            </TouchableOpacity>
                            <Text style={styles.qrUpiId}>{upiId}</Text>
                            <Text style={styles.qrAmountLabel}>₹{formatCurrency(t.amount)}</Text>
                          </View>
                        )}
                      </View>
                    </View>
                  );
                })
              ) : (
                MEMBERS.map((member, idx) => (
                  <View key={idx} style={[styles.txCard, { opacity: 0.45 }]}>
                    <View style={styles.txMainRow}>
                      <View style={styles.txPeopleRow}>
                        <View style={styles.emptyBadge}>
                          <Text style={styles.emptyBadgeText}>{member}</Text>
                        </View>
                        <Text style={styles.paysLabel}>PAYS</Text>
                        <View style={styles.emptyBadge}>
                          <Text style={styles.emptyBadgeText}>-</Text>
                        </View>
                      </View>
                      <Text style={[styles.txAmount, { color: 'rgba(255,255,255,0.35)' }]}>
                        ₹0
                      </Text>
                    </View>
                  </View>
                ))
              )}
            </View>
          </View>

          {/* SHOP STATUS */}
          <View style={[styles.sectionCard, cardShadow]}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionTitleRow}>
                <View style={[styles.sectionIconBadge, { backgroundColor: colors.indigo600 }]}>
                  <Building2 size={18} color={colors.white} />
                </View>
                <Text style={styles.sectionTitle}>Shop Status</Text>
              </View>
              {shops.length === 0 && hasAnyShops && (
                <TouchableOpacity
                  onPress={handleSeedShops}
                  disabled={submitting}
                  style={styles.copyShopsBtn}
                >
                  {submitting ? (
                    <ActivityIndicator size="small" color={colors.white} />
                  ) : (
                    <Plus size={14} color={colors.white} />
                  )}
                  <Text style={styles.copyShopsText}>Copy Shops</Text>
                </TouchableOpacity>
              )}
            </View>

            <View style={styles.shopsContainer}>
              {shops.length === 0 && (
                <Text style={styles.emptyText}>No shops added for this month yet.</Text>
              )}
              {shops.map((shop) => {
                const record = records.find((r) => r.shop_id === shop.id);
                const isPaid = !!record;
                const isProcessing = processingId === shop.id;
                const pastDue = arrears[shop.name] || 0;
                const totalObligation = shop.base_rent + pastDue;
                const paidAmount = record?.amount_paid || 0;
                const outstandingBalance = totalObligation - paidAmount;

                return (
                  <View key={shop.id} style={styles.shopItemCard}>
                    <View style={styles.shopTopRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.shopName}>{shop.name}</Text>
                        <Text style={styles.shopRentSub}>
                          Rent: ₹{formatCurrency(shop.base_rent)}
                        </Text>
                      </View>
                      <View style={styles.shopRightActions}>
                        {isPaid && (
                          <View style={styles.paidPill}>
                            <Text style={styles.paidPillText}>PAID</Text>
                          </View>
                        )}
                        <TouchableOpacity
                          onPress={() => {
                            setEditingShopId(shop.id);
                            setNewShopName(shop.name);
                            setNewShopRent(shop.base_rent.toString());
                          }}
                          style={styles.iconBtnGray}
                        >
                          <Pencil size={16} color={colors.slate400} />
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => deleteShop(shop.id)}
                          disabled={isProcessing}
                          style={styles.iconBtnRose}
                        >
                          {isProcessing ? (
                            <ActivityIndicator size="small" color={colors.rose500} />
                          ) : (
                            <Trash2 size={16} color={colors.rose400} />
                          )}
                        </TouchableOpacity>
                      </View>
                    </View>

                    <View style={styles.shopMetricsBox}>
                      <View style={styles.shopMetricsTop}>
                        <View>
                          <Text style={styles.metricLabel}>ARREARS</Text>
                          {pastDue > 0 ? (
                            <Text style={styles.arrearsVal}>₹{formatCurrency(pastDue)}</Text>
                          ) : (
                            <View style={styles.clearRow}>
                              <CheckCircle2 size={13} color={colors.emerald600} />
                              <Text style={styles.clearText}>Clear</Text>
                            </View>
                          )}
                        </View>
                        <View style={{ alignItems: 'flex-end' }}>
                          <Text style={styles.metricLabel}>DUE</Text>
                          <Text
                            style={[
                              styles.dueVal,
                              {
                                color:
                                  outstandingBalance > 0 ? colors.rose600 : colors.emerald600,
                              },
                            ]}
                          >
                            ₹{formatCurrency(outstandingBalance)}
                          </Text>
                        </View>
                      </View>

                      <View style={styles.shopMetricsBottom}>
                        <Text style={[styles.metricLabel, { color: colors.emerald600 }]}>
                          PAID
                        </Text>
                        <Text style={styles.paidVal}>₹{formatCurrency(paidAmount)}</Text>
                      </View>
                    </View>

                    {!isPaid ? (
                      <TouchableOpacity
                        onPress={() =>
                          handleOpenPaymentModal(shop, record, outstandingBalance)
                        }
                        style={styles.recordPayBtn}
                      >
                        <CreditCard size={18} color={colors.white} />
                        <Text style={styles.recordPayText}>Record Payment</Text>
                      </TouchableOpacity>
                    ) : (
                      <View style={styles.paidActionRow}>
                        <View style={styles.paidSummaryBox}>
                          <View>
                            <Text style={styles.paidSummaryLabel}>PAID</Text>
                            <Text style={styles.paidCollectorText}>
                              to {record?.collected_by}
                            </Text>
                          </View>
                          <Text style={styles.paidSummaryAmount}>
                            ₹{formatCurrency(record.amount_paid)}
                          </Text>
                        </View>
                        <TouchableOpacity
                          onPress={() =>
                            handleOpenPaymentModal(shop, record, outstandingBalance)
                          }
                          style={styles.paidSquareBtn}
                        >
                          <Pencil size={18} color={colors.slate400} />
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => clearPayment(shop.id)}
                          style={[styles.paidSquareBtn, { borderColor: colors.rose100 }]}
                        >
                          <X size={18} color={colors.rose400} />
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                );
              })}
            </View>

            {/* Add / Edit Shop Footer */}
            <View style={styles.addShopFooter}>
              <TextInput
                style={styles.addShopInput}
                placeholder="Shop Name"
                placeholderTextColor={colors.slate400}
                value={newShopName}
                onChangeText={setNewShopName}
              />
              <View style={styles.addShopRow}>
                <TextInput
                  style={[styles.addShopInput, { flex: 1 }]}
                  placeholder="Rent"
                  placeholderTextColor={colors.slate400}
                  keyboardType="numeric"
                  value={newShopRent}
                  onChangeText={setNewShopRent}
                />
                <TouchableOpacity
                  onPress={handleSaveShop}
                  disabled={submitting}
                  style={styles.addShopBtn}
                >
                  {submitting ? (
                    <ActivityIndicator size="small" color={colors.white} />
                  ) : (
                    <>
                      {editingShopId ? (
                        <Save size={16} color={colors.white} />
                      ) : (
                        <Plus size={16} color={colors.white} />
                      )}
                      <Text style={styles.addShopBtnText}>
                        {editingShopId ? 'Update' : 'Add Shop'}
                      </Text>
                    </>
                  )}
                </TouchableOpacity>
                {editingShopId && (
                  <TouchableOpacity
                    onPress={() => {
                      setEditingShopId(null);
                      setNewShopName('');
                      setNewShopRent('');
                    }}
                    style={styles.cancelEditShopBtn}
                  >
                    <X size={18} color={colors.slate400} />
                  </TouchableOpacity>
                )}
              </View>
            </View>
          </View>

          {/* QUICK EXPENSE RECORD */}
          <View style={[styles.sectionCard, cardShadow, { padding: 20 }]}>
            <View style={[styles.sectionTitleRow, { marginBottom: 18 }]}>
              <View style={[styles.sectionIconBadge, { backgroundColor: colors.violet600 }]}>
                <CreditCard size={20} color={colors.white} />
              </View>
              <Text style={styles.sectionTitle}>Quick Expense Record</Text>
            </View>

            <View style={styles.expenseForm}>
              <View>
                <Text style={styles.inputFieldLabel}>DESCRIPTION</Text>
                {isCustomExpense ? (
                  <View style={styles.customExpInputWrap}>
                    <TextInput
                      style={styles.expenseTextInput}
                      placeholder="What did you pay for?"
                      placeholderTextColor={colors.slate400}
                      value={newExpenseDesc}
                      onChangeText={setNewExpenseDesc}
                      autoFocus
                    />
                    <TouchableOpacity
                      onPress={() => setIsCustomExpense(false)}
                      style={styles.listToggleBtn}
                    >
                      <List size={18} color={colors.slate500} />
                    </TouchableOpacity>
                  </View>
                ) : (
                  <TouchableOpacity
                    onPress={() => setCategoryPickerOpen(true)}
                    style={styles.selectBox}
                  >
                    <Text
                      style={[
                        styles.selectBoxText,
                        !newExpenseDesc && { color: colors.slate400 },
                      ]}
                    >
                      {newExpenseDesc || 'Select Category'}
                    </Text>
                    <ChevronRight
                      size={18}
                      color={colors.slate400}
                      style={{ transform: [{ rotate: '90deg' }] }}
                    />
                  </TouchableOpacity>
                )}
              </View>

              <View style={styles.twoColRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputFieldLabel}>AMOUNT</Text>
                  <View style={styles.amountInputWrap}>
                    <Text style={styles.amountRupee}>₹</Text>
                    <TextInput
                      style={styles.amountInput}
                      placeholder="0"
                      placeholderTextColor={colors.slate400}
                      keyboardType="numeric"
                      value={newExpenseAmount}
                      onChangeText={setNewExpenseAmount}
                    />
                  </View>
                </View>

                <View style={{ flex: 1 }}>
                  <Text style={styles.inputFieldLabel}>PAID BY</Text>
                  <TouchableOpacity
                    onPress={() => setPayerPickerOpen(true)}
                    style={styles.selectBox}
                  >
                    <Text style={styles.selectBoxText} numberOfLines={1}>
                      {newExpensePayer || 'Select'}
                    </Text>
                    <UserCircle size={18} color={colors.slate400} />
                  </TouchableOpacity>
                </View>
              </View>

              <TouchableOpacity
                onPress={addExpense}
                disabled={submitting || !newExpenseDesc || !newExpenseAmount}
                style={[
                  styles.recordExpenseBtn,
                  (submitting || !newExpenseDesc || !newExpenseAmount) && { opacity: 0.5 },
                ]}
              >
                {submitting ? (
                  <ActivityIndicator color={colors.white} />
                ) : (
                  <>
                    <Plus size={18} color={colors.white} />
                    <Text style={styles.recordExpenseText}>Record Expense</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </View>

          {/* EXPENDITURES */}
          <View style={[styles.sectionCard, cardShadow]}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionTitleRow}>
                <View style={[styles.sectionIconBadge, { backgroundColor: colors.rose50 }]}>
                  <Receipt size={20} color={colors.rose500} />
                </View>
                <Text style={styles.sectionTitle}>Expenditures</Text>
              </View>
              <View style={styles.totalExpPill}>
                <Text style={styles.totalExpPillText}>
                  Total: ₹{formatCurrency(monthlyData.totalExpenses)}
                </Text>
              </View>
            </View>

            <View style={{ padding: 16, gap: 10 }}>
              {expenses.length === 0 ? (
                <Text style={styles.emptyText}>No expenses recorded for this month.</Text>
              ) : (
                expenses.map((exp) => (
                  <View key={exp.id} style={styles.expenseRowCard}>
                    <View style={styles.expenseLeft}>
                      <View style={styles.expenseIconCircle}>
                        <Receipt size={18} color={colors.slate400} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.expenseDesc}>{exp.description}</Text>
                        <Text style={styles.expensePayer}>
                          PAID BY <Text style={{ color: colors.indigo500 }}>{exp.paid_by}</Text>
                        </Text>
                      </View>
                    </View>
                    <View style={styles.expenseRight}>
                      <Text style={styles.expenseAmount}>-₹{formatCurrency(exp.amount)}</Text>
                      <TouchableOpacity
                        onPress={() => deleteExpense(exp.id)}
                        disabled={processingId === exp.id}
                        style={{ padding: 6 }}
                      >
                        {processingId === exp.id ? (
                          <ActivityIndicator size="small" color={colors.rose500} />
                        ) : (
                          <Trash2 size={18} color={colors.slate300} />
                        )}
                      </TouchableOpacity>
                    </View>
                  </View>
                ))
              )}
            </View>
          </View>

          {/* BALANCE SHEET */}
          <View style={[styles.sectionCard, cardShadow, { padding: 20 }]}>
            <View style={[styles.sectionTitleRow, { marginBottom: 16 }]}>
              <View style={[styles.sectionIconBadge, { backgroundColor: colors.indigo50 }]}>
                <UserCircle size={20} color={colors.indigo600} />
              </View>
              <Text style={styles.sectionTitle}>Balance Sheet</Text>
            </View>

            <View style={{ gap: 10 }}>
              {monthlyData.settlements.map((s, idx) => {
                const isPays = s.balance > 1;
                const isGets = s.balance < -1;
                return (
                  <View key={idx} style={styles.balanceRow}>
                    <Text style={styles.balanceMember}>{s.member}</Text>
                    <View
                      style={[
                        styles.balanceBadge,
                        isPays
                          ? { backgroundColor: colors.rose100 }
                          : isGets
                            ? { backgroundColor: colors.emerald100 }
                            : { backgroundColor: colors.slate200 },
                      ]}
                    >
                      <Text
                        style={[
                          styles.balanceBadgeText,
                          isPays
                            ? { color: colors.rose600 }
                            : isGets
                              ? { color: colors.emerald600 }
                              : { color: colors.slate500 },
                        ]}
                      >
                        {isPays
                          ? `Pays ₹${formatCurrency(s.balance)}`
                          : isGets
                            ? `Gets ₹${formatCurrency(Math.abs(s.balance))}`
                            : 'Settled'}
                      </Text>
                    </View>
                  </View>
                );
              })}
            </View>
          </View>

          {/* UPI IDs SETTINGS */}
          <View style={[styles.sectionCard, cardShadow, { padding: 20 }]}>
            <View style={[styles.sectionTitleRow, { marginBottom: 4 }]}>
              <View style={[styles.sectionIconBadge, { backgroundColor: colors.violet50 }]}>
                <Smartphone size={20} color={colors.violet600} />
              </View>
              <Text style={styles.sectionTitle}>UPI IDs</Text>
            </View>
            <Text style={styles.upiSubtitle}>
              Tap pencil to add or edit any member's UPI ID
            </Text>

            <View style={{ gap: 10 }}>
              {MEMBERS.map((member) => {
                const savedUpi = memberUpiIds[member] || '';
                const isEditing = editingUpiMember === member;

                return (
                  <View key={member} style={styles.upiCard}>
                    <View style={styles.upiCardHeader}>
                      <Text style={styles.upiMemberName}>{member}</Text>
                      {!isEditing && (
                        <TouchableOpacity
                          onPress={() => {
                            setEditingUpiMember(member);
                            setUpiEditValue(savedUpi);
                          }}
                          style={{ padding: 4 }}
                        >
                          <Pencil size={14} color={colors.slate400} />
                        </TouchableOpacity>
                      )}
                    </View>

                    {isEditing ? (
                      <View style={styles.upiEditRow}>
                        <TextInput
                          style={styles.upiEditInput}
                          placeholder="e.g. name@ybl"
                          placeholderTextColor={colors.slate400}
                          value={upiEditValue}
                          onChangeText={setUpiEditValue}
                          autoCapitalize="none"
                          autoFocus
                        />
                        <TouchableOpacity
                          onPress={async () => {
                            setSavingUpi(true);
                            try {
                              const updated = await api.saveUserUpiId(
                                user.id,
                                familyId,
                                member,
                                upiEditValue.trim()
                              );
                              setMemberUpiIds(updated);
                              setEditingUpiMember(null);
                            } catch (e) {
                              console.error('Failed to save UPI ID:', e);
                            } finally {
                              setSavingUpi(false);
                            }
                          }}
                          disabled={savingUpi}
                          style={styles.upiSaveBtn}
                        >
                          {savingUpi ? (
                            <ActivityIndicator size="small" color={colors.white} />
                          ) : (
                            <Text style={styles.upiSaveBtnText}>Save</Text>
                          )}
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => setEditingUpiMember(null)}
                          style={styles.upiCancelBtn}
                        >
                          <X size={14} color={colors.slate500} />
                        </TouchableOpacity>
                      </View>
                    ) : savedUpi ? (
                      <View style={styles.upiSavedRow}>
                        <View style={styles.upiBadge}>
                          <Text style={styles.upiBadgeText}>{savedUpi}</Text>
                        </View>
                        <CheckCircle2 size={14} color={colors.emerald500} />
                      </View>
                    ) : (
                      <Text style={styles.upiNotSet}>Not set — tap pencil to add</Text>
                    )}
                  </View>
                );
              })}
            </View>
          </View>

          {/* IMPORTANT NOTE */}
          <View style={styles.noteCard}>
            <AlertCircle size={22} color={colors.amber500} />
            <View style={{ flex: 1 }}>
              <Text style={styles.noteTitle}>IMPORTANT NOTE</Text>
              <Text style={styles.noteBody}>
                All changes are synced in real-time. Rent is split equally (1/{MEMBERS.length})
                after deducting expenses. Ensure all payments are recorded accurately.
              </Text>
            </View>
          </View>

          {/* SHARE VIA WHATSAPP / PDF */}
          <TouchableOpacity onPress={handleSharePdf} style={[styles.shareBigBtn, cardShadow]}>
            <Share2 size={20} color={colors.white} />
            <Text style={styles.shareBigText}>Share Report via WhatsApp / PDF</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* PAYMENT MODAL */}
      <Modal
        visible={paymentModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setPaymentModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalHeaderSub}>RECORD PAYMENT</Text>
              <Text style={styles.modalHeaderTitle}>{selectedShop?.name}</Text>
            </View>

            <View style={styles.modalBody}>
              <View style={styles.modalInfoGrid}>
                <View style={styles.modalInfoBox}>
                  <Text style={styles.modalInfoLabel}>BASE RENT</Text>
                  <Text style={styles.modalInfoVal}>
                    ₹{formatCurrency(selectedShop?.base_rent || 0)}
                  </Text>
                </View>
                <View
                  style={[
                    styles.modalInfoBox,
                    { backgroundColor: colors.rose50, borderColor: colors.rose100 },
                  ]}
                >
                  <Text style={[styles.modalInfoLabel, { color: colors.rose400 }]}>ARREARS</Text>
                  <Text style={[styles.modalInfoVal, { color: colors.rose600 }]}>
                    ₹{formatCurrency((selectedShop && arrears[selectedShop.name]) || 0)}
                  </Text>
                </View>
              </View>

              <View>
                <Text style={styles.inputFieldLabel}>AMOUNT COLLECTED</Text>
                <View style={styles.amountInputWrap}>
                  <Text style={styles.amountRupee}>₹</Text>
                  <TextInput
                    style={styles.amountInput}
                    keyboardType="numeric"
                    value={paymentAmount}
                    onChangeText={setPaymentAmount}
                    placeholder="0"
                    placeholderTextColor={colors.slate400}
                    autoFocus
                  />
                </View>
              </View>

              <View>
                <Text style={styles.inputFieldLabel}>COLLECTED BY</Text>
                <View style={styles.collectorRow}>
                  {MEMBERS.map((m) => {
                    const active = paymentCollector === m;
                    return (
                      <TouchableOpacity
                        key={m}
                        onPress={() => setPaymentCollector(m)}
                        style={[styles.collectorPill, active && styles.collectorPillActive]}
                      >
                        <Text
                          style={[
                            styles.collectorText,
                            active && styles.collectorTextActive,
                          ]}
                          numberOfLines={1}
                        >
                          {m}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              <View style={styles.modalBtnRow}>
                <TouchableOpacity
                  onPress={() => setPaymentModalOpen(false)}
                  style={styles.modalCancelBtn}
                >
                  <Text style={styles.modalCancelText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={submitPayment}
                  disabled={submitting}
                  style={styles.modalSaveBtn}
                >
                  {submitting ? (
                    <ActivityIndicator color={colors.white} />
                  ) : (
                    <>
                      <Save size={18} color={colors.white} />
                      <Text style={styles.modalSaveText}>Save Payment</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </View>
      </Modal>

      {/* EXPENSE CATEGORY PICKER MODAL */}
      <Modal
        visible={categoryPickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setCategoryPickerOpen(false)}
      >
        <TouchableOpacity
          activeOpacity={1}
          onPress={() => setCategoryPickerOpen(false)}
          style={styles.pickerBackdrop}
        >
          <View style={styles.pickerSheet}>
            <Text style={styles.pickerTitle}>Select Expense Category</Text>
            <TouchableOpacity
              onPress={() => {
                setIsCustomExpense(true);
                setNewExpenseDesc('');
                setCategoryPickerOpen(false);
              }}
              style={[styles.pickerOption, { backgroundColor: colors.violet50 }]}
            >
              <Text style={[styles.pickerOptionText, { color: colors.violet600 }]}>
                + Custom Entry
              </Text>
            </TouchableOpacity>
            {PREDEFINED_EXPENSES.map((exp) => (
              <TouchableOpacity
                key={exp}
                onPress={() => {
                  setNewExpenseDesc(exp);
                  setCategoryPickerOpen(false);
                }}
                style={styles.pickerOption}
              >
                <Text style={styles.pickerOptionText}>{exp}</Text>
                {newExpenseDesc === exp && <Check size={16} color={colors.indigo600} />}
              </TouchableOpacity>
            ))}
          </View>
        </TouchableOpacity>
      </Modal>

      {/* PAYER PICKER MODAL */}
      <Modal
        visible={payerPickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setPayerPickerOpen(false)}
      >
        <TouchableOpacity
          activeOpacity={1}
          onPress={() => setPayerPickerOpen(false)}
          style={styles.pickerBackdrop}
        >
          <View style={styles.pickerSheet}>
            <Text style={styles.pickerTitle}>Paid By</Text>
            {MEMBERS.map((m) => (
              <TouchableOpacity
                key={m}
                onPress={() => {
                  setNewExpensePayer(m);
                  setPayerPickerOpen(false);
                }}
                style={styles.pickerOption}
              >
                <Text style={styles.pickerOptionText}>{m}</Text>
                {newExpensePayer === m && <Check size={16} color={colors.indigo600} />}
              </TouchableOpacity>
            ))}
          </View>
        </TouchableOpacity>
      </Modal>
    </SafeAreaView>
  );
};

interface StatCardProps {
  title: string;
  value: number;
  type: 'success' | 'danger' | 'primary' | 'warning';
  Icon: React.ComponentType<{ size?: number; color?: string }>;
}

const StatCard: React.FC<StatCardProps> = ({ title, value, type, Icon }) => {
  const palette = {
    success: {
      border: colors.emerald100,
      iconBg: colors.emerald50,
      iconColor: colors.emerald600,
      textColor: colors.emerald700,
    },
    danger: {
      border: colors.rose100,
      iconBg: colors.rose50,
      iconColor: colors.rose600,
      textColor: colors.rose700,
    },
    primary: {
      border: colors.indigo100,
      iconBg: colors.indigo50,
      iconColor: colors.indigo600,
      textColor: colors.indigo700,
    },
    warning: {
      border: colors.amber100,
      iconBg: colors.amber50,
      iconColor: colors.amber600,
      textColor: colors.amber700,
    },
  }[type];

  return (
    <View style={[styles.statCard, softShadow, { borderColor: palette.border }]}>
      <View style={styles.statTopRow}>
        <Text style={styles.statTitle}>{title.toUpperCase()}</Text>
        <View style={[styles.statIconBox, { backgroundColor: palette.iconBg }]}>
          <Icon size={16} color={palette.iconColor} />
        </View>
      </View>
      <Text style={[styles.statValue, { color: palette.textColor }]}>
        ₹{formatCurrency(Math.abs(value))}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.bgGray },
  loadingScreen: {
    flex: 1,
    backgroundColor: colors.bgGray,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  loadingText: { fontSize: 15, fontWeight: '600', color: colors.slate500 },
  header: {
    backgroundColor: colors.white,
    borderBottomWidth: 1,
    borderBottomColor: colors.slate200,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 14,
    gap: 12,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brandBadge: {
    backgroundColor: colors.indigo600,
    padding: 10,
    borderRadius: 14,
  },
  brandTitle: { fontSize: 18, fontWeight: '900', color: colors.slate900 },
  brandSub: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.slate500,
    letterSpacing: 1,
    marginTop: 2,
  },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  shareHeaderBtn: {
    height: 40,
    paddingHorizontal: 14,
    backgroundColor: colors.emerald600,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  shareHeaderText: { color: colors.white, fontWeight: '700', fontSize: 13 },
  logoutBtn: {
    width: 40,
    height: 40,
    backgroundColor: colors.slate100,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.slate200,
    alignItems: 'center',
    justifyContent: 'center',
  },
  periodBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.slate100,
    padding: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.slate200,
  },
  periodArrow: {
    width: 38,
    height: 38,
    backgroundColor: colors.white,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  periodCenter: { alignItems: 'center' },
  periodLabel: {
    fontSize: 9,
    fontWeight: '900',
    color: colors.slate400,
    letterSpacing: 1.5,
  },
  periodValue: { fontSize: 14, fontWeight: '700', color: colors.slate800 },
  scrollBody: { padding: 16, gap: 20, paddingBottom: 40 },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  statCard: {
    width: '48%',
    backgroundColor: colors.white,
    borderRadius: 24,
    borderWidth: 1,
    padding: 16,
    minHeight: 108,
    justifyContent: 'space-between',
  },
  statTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  statTitle: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.slate400,
    letterSpacing: 1,
    flex: 1,
  },
  statIconBox: { padding: 8, borderRadius: 12 },
  statValue: { fontSize: 22, fontWeight: '800', letterSpacing: -0.5, marginTop: 8 },
  settlementCard: {
    backgroundColor: colors.slate900,
    borderRadius: 28,
    padding: 20,
    gap: 16,
  },
  settlementHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  settlementTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  settlementIconBox: {
    padding: 6,
    backgroundColor: 'rgba(99, 102, 241, 0.2)',
    borderRadius: 8,
  },
  settlementTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.slate400,
    letterSpacing: 1.2,
  },
  settleUpBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.emerald600,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
  },
  settleUpText: { color: colors.white, fontSize: 11, fontWeight: '700' },
  settlementList: { gap: 12 },
  txCard: {
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    overflow: 'hidden',
  },
  txMainRow: {
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  txPeopleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 },
  fromBadge: {
    backgroundColor: 'rgba(244, 63, 94, 0.2)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    maxWidth: 96,
  },
  fromBadgeText: { color: colors.rose300, fontSize: 11, fontWeight: '700' },
  paysLabel: { color: 'rgba(255,255,255,0.4)', fontSize: 10, fontWeight: '700' },
  toBadge: {
    backgroundColor: 'rgba(16, 185, 129, 0.2)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    maxWidth: 96,
  },
  toBadgeText: { color: colors.emerald300, fontSize: 11, fontWeight: '700' },
  emptyBadge: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    minWidth: 70,
    alignItems: 'center',
  },
  emptyBadgeText: { color: colors.slate300, fontSize: 11, fontWeight: '700' },
  txAmount: { color: colors.white, fontSize: 18, fontWeight: '900' },
  txActionArea: { paddingHorizontal: 14, paddingBottom: 14 },
  upiBtnRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  qrToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.indigo600,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
  },
  qrToggleText: { color: colors.white, fontSize: 12, fontWeight: '700' },
  upiAppBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(99, 102, 241, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(129, 140, 248, 0.3)',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
  },
  upiAppBtnText: { color: colors.indigo300, fontSize: 12, fontWeight: '700' },
  limitWarningBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.25)',
    borderRadius: 12,
    padding: 10,
  },
  limitWarningText: { color: colors.amber300, fontSize: 11, fontWeight: '600', flex: 1 },
  noUpiText: { color: colors.slate500, fontSize: 12, fontStyle: 'italic' },
  qrPanel: {
    marginTop: 12,
    backgroundColor: 'rgba(15, 23, 42, 0.95)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    borderRadius: 22,
    padding: 18,
    alignItems: 'center',
    gap: 10,
  },
  qrTitle: { color: colors.white, fontSize: 13, fontWeight: '900' },
  qrHint: { color: colors.slate400, fontSize: 11, textAlign: 'center', lineHeight: 16 },
  qrWrapper: {
    backgroundColor: colors.white,
    padding: 14,
    borderRadius: 18,
  },
  qrUpiId: { color: colors.slate400, fontSize: 11 },
  qrAmountLabel: { color: colors.indigo400, fontSize: 15, fontWeight: '900' },

  sectionCard: {
    backgroundColor: colors.white,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: colors.slate100,
    overflow: 'hidden',
  },
  sectionHeader: {
    padding: 18,
    borderBottomWidth: 1,
    borderBottomColor: colors.slate100,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  sectionIconBadge: { padding: 9, borderRadius: 12 },
  sectionTitle: { fontSize: 17, fontWeight: '800', color: colors.slate800 },
  copyShopsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.emerald600,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
  },
  copyShopsText: { color: colors.white, fontSize: 12, fontWeight: '700' },
  shopsContainer: { padding: 14, gap: 12, backgroundColor: colors.slate50 },
  emptyText: {
    textAlign: 'center',
    paddingVertical: 20,
    color: colors.slate400,
    fontSize: 13,
    fontStyle: 'italic',
  },
  shopItemCard: {
    backgroundColor: colors.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.slate100,
    padding: 16,
    gap: 14,
  },
  shopTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  shopName: { fontSize: 17, fontWeight: '800', color: colors.slate900 },
  shopRentSub: { fontSize: 13, color: colors.slate400, marginTop: 2 },
  shopRightActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  paidPill: {
    backgroundColor: colors.emerald100,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 99,
  },
  paidPillText: { fontSize: 10, fontWeight: '800', color: colors.emerald700 },
  iconBtnGray: { padding: 8, backgroundColor: colors.slate50, borderRadius: 10 },
  iconBtnRose: { padding: 8, backgroundColor: colors.rose50, borderRadius: 10 },
  shopMetricsBox: {
    backgroundColor: colors.slate50,
    borderRadius: 14,
    padding: 14,
    gap: 12,
  },
  shopMetricsTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: colors.slate200,
    paddingBottom: 12,
  },
  metricLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.slate400,
    letterSpacing: 1,
  },
  arrearsVal: { fontSize: 17, fontWeight: '900', color: colors.rose600, marginTop: 3 },
  clearRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  clearText: { fontSize: 13, fontWeight: '700', color: colors.emerald600 },
  dueVal: { fontSize: 17, fontWeight: '800', marginTop: 3 },
  shopMetricsBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  paidVal: { fontSize: 17, fontWeight: '800', color: colors.emerald700 },
  recordPayBtn: {
    backgroundColor: colors.slate900,
    paddingVertical: 14,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  recordPayText: { color: colors.white, fontSize: 14, fontWeight: '700' },
  paidActionRow: { flexDirection: 'row', gap: 8, alignItems: 'stretch' },
  paidSummaryBox: {
    flex: 1,
    backgroundColor: colors.emerald50,
    borderWidth: 1,
    borderColor: colors.emerald100,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  paidSummaryLabel: { fontSize: 10, fontWeight: '800', color: colors.emerald600 },
  paidCollectorText: { fontSize: 11, color: colors.slate400 },
  paidSummaryAmount: { fontSize: 18, fontWeight: '800', color: colors.emerald700 },
  paidSquareBtn: {
    width: 48,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.slate200,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addShopFooter: {
    padding: 16,
    backgroundColor: colors.slate50,
    borderTopWidth: 1,
    borderTopColor: colors.slate100,
    gap: 10,
  },
  addShopRow: { flexDirection: 'row', gap: 10 },
  addShopInput: {
    height: 48,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.slate200,
    borderRadius: 14,
    paddingHorizontal: 14,
    fontSize: 14,
    fontWeight: '700',
    color: colors.slate700,
  },
  addShopBtn: {
    height: 48,
    paddingHorizontal: 18,
    backgroundColor: colors.slate900,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  addShopBtnText: { color: colors.white, fontSize: 14, fontWeight: '700' },
  cancelEditShopBtn: {
    width: 48,
    height: 48,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.slate200,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },

  expenseForm: { gap: 14 },
  inputFieldLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.slate400,
    letterSpacing: 1,
    marginBottom: 6,
    marginLeft: 2,
  },
  customExpInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.slate50,
    borderWidth: 2,
    borderColor: colors.slate100,
    borderRadius: 16,
    height: 54,
    paddingLeft: 14,
    paddingRight: 8,
  },
  expenseTextInput: { flex: 1, fontSize: 16, fontWeight: '700', color: colors.slate700 },
  listToggleBtn: {
    padding: 8,
    backgroundColor: colors.white,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.slate100,
  },
  selectBox: {
    height: 54,
    backgroundColor: colors.slate50,
    borderWidth: 2,
    borderColor: colors.slate100,
    borderRadius: 16,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  selectBoxText: { fontSize: 15, fontWeight: '700', color: colors.slate700, flex: 1 },
  twoColRow: { flexDirection: 'row', gap: 12 },
  amountInputWrap: {
    height: 54,
    backgroundColor: colors.slate50,
    borderWidth: 2,
    borderColor: colors.slate100,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
  },
  amountRupee: { fontSize: 18, fontWeight: '700', color: colors.slate400, marginRight: 6 },
  amountInput: { flex: 1, fontSize: 20, fontWeight: '900', color: colors.slate800 },
  recordExpenseBtn: {
    height: 54,
    backgroundColor: colors.slate900,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
  },
  recordExpenseText: { color: colors.white, fontSize: 15, fontWeight: '700' },

  totalExpPill: {
    backgroundColor: colors.rose50,
    borderWidth: 1,
    borderColor: colors.rose100,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
  },
  totalExpPillText: { fontSize: 12, fontWeight: '700', color: colors.rose600 },
  expenseRowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.slate100,
    borderRadius: 16,
    padding: 12,
    gap: 10,
  },
  expenseLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  expenseIconCircle: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: colors.slate50,
    borderWidth: 1,
    borderColor: colors.slate100,
    alignItems: 'center',
    justifyContent: 'center',
  },
  expenseDesc: { fontSize: 14, fontWeight: '700', color: colors.slate700 },
  expensePayer: { fontSize: 10, fontWeight: '700', color: colors.slate400, marginTop: 2 },
  expenseRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  expenseAmount: { fontSize: 16, fontWeight: '800', color: colors.rose500 },

  balanceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 14,
    backgroundColor: colors.slate50,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.slate100,
  },
  balanceMember: { fontSize: 14, fontWeight: '700', color: colors.slate700 },
  balanceBadge: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10 },
  balanceBadgeText: { fontSize: 12, fontWeight: '800' },

  upiSubtitle: { fontSize: 11, color: colors.slate400, marginBottom: 14, marginLeft: 4 },
  upiCard: {
    backgroundColor: colors.slate50,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.slate100,
  },
  upiCardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  upiMemberName: { fontSize: 14, fontWeight: '700', color: colors.slate700 },
  upiEditRow: { flexDirection: 'row', gap: 8, marginTop: 10, alignItems: 'center' },
  upiEditInput: {
    flex: 1,
    height: 40,
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors.indigo300,
    borderRadius: 10,
    paddingHorizontal: 10,
    fontSize: 13,
    fontWeight: '600',
    color: colors.slate700,
  },
  upiSaveBtn: {
    height: 40,
    paddingHorizontal: 14,
    backgroundColor: colors.indigo600,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  upiSaveBtnText: { color: colors.white, fontSize: 12, fontWeight: '700' },
  upiCancelBtn: {
    height: 40,
    paddingHorizontal: 10,
    backgroundColor: colors.slate100,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  upiSavedRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  upiBadge: {
    backgroundColor: colors.indigo50,
    borderWidth: 1,
    borderColor: colors.indigo100,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  upiBadgeText: { fontSize: 12, color: colors.indigo600, fontWeight: '600' },
  upiNotSet: { fontSize: 12, color: colors.slate400, fontStyle: 'italic', marginTop: 4 },

  noteCard: {
    backgroundColor: colors.amber50,
    borderWidth: 1,
    borderColor: colors.amber100,
    borderRadius: 24,
    padding: 18,
    flexDirection: 'row',
    gap: 12,
  },
  noteTitle: { fontSize: 11, fontWeight: '800', color: colors.amber600, letterSpacing: 1 },
  noteBody: { fontSize: 12, color: colors.amber700, lineHeight: 18, marginTop: 4 },

  shareBigBtn: {
    backgroundColor: colors.emerald600,
    borderRadius: 22,
    paddingVertical: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  shareBigText: { color: colors.white, fontSize: 16, fontWeight: '800' },

  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    overflow: 'hidden',
  },
  modalHeader: {
    backgroundColor: colors.indigo600,
    padding: 22,
  },
  modalHeaderSub: {
    fontSize: 11,
    fontWeight: '700',
    color: 'rgba(255,255,255,0.8)',
    letterSpacing: 1.5,
  },
  modalHeaderTitle: { fontSize: 26, fontWeight: '900', color: colors.white, marginTop: 4 },
  modalBody: { padding: 22, gap: 18 },
  modalInfoGrid: { flexDirection: 'row', gap: 12 },
  modalInfoBox: {
    flex: 1,
    backgroundColor: colors.slate50,
    borderWidth: 1,
    borderColor: colors.slate100,
    borderRadius: 16,
    padding: 14,
  },
  modalInfoLabel: { fontSize: 10, fontWeight: '700', color: colors.slate400, letterSpacing: 1 },
  modalInfoVal: { fontSize: 18, fontWeight: '800', color: colors.slate700, marginTop: 4 },
  collectorRow: {
    flexDirection: 'row',
    backgroundColor: colors.slate100,
    padding: 6,
    borderRadius: 16,
    gap: 6,
  },
  collectorPill: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
  collectorPillActive: { backgroundColor: colors.white },
  collectorText: { fontSize: 12, fontWeight: '700', color: colors.slate400 },
  collectorTextActive: { color: colors.indigo600 },
  modalBtnRow: { flexDirection: 'row', gap: 10, marginTop: 6 },
  modalCancelBtn: {
    flex: 1,
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.slate100,
  },
  modalCancelText: { fontSize: 15, fontWeight: '700', color: colors.slate500 },
  modalSaveBtn: {
    flex: 2,
    height: 52,
    borderRadius: 16,
    backgroundColor: colors.slate900,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  modalSaveText: { fontSize: 15, fontWeight: '700', color: colors.white },

  pickerBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    padding: 24,
  },
  pickerSheet: {
    backgroundColor: colors.white,
    borderRadius: 24,
    padding: 18,
    gap: 6,
  },
  pickerTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.slate800,
    marginBottom: 8,
    paddingHorizontal: 6,
  },
  pickerOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  pickerOptionText: { fontSize: 15, fontWeight: '700', color: colors.slate700 },
});

export default DashboardScreen;

