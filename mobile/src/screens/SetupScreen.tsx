import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Users,
  Building2,
  ArrowRight,
  ArrowLeft,
  Plus,
  Trash2,
  Check,
  Sparkles,
  UserPlus,
  Store,
  ClipboardList,
  Smartphone,
} from 'lucide-react-native';
import { api, supabase } from '../services/api';
import { EXPENSE_SUGGESTIONS } from '../const';
import { colors, cardShadow } from '../theme';

interface SetupScreenProps {
  user: any;
  familyId: string;
  onSetupComplete: (members: string[], expenses: string[], familyId: string) => void;
  onLogout?: () => void;
}

interface ShopEntry {
  name: string;
  baseRent: string;
}

export const SetupScreen: React.FC<SetupScreenProps> = ({
  user,
  familyId: initialFamilyId,
  onSetupComplete,
  onLogout,
}) => {
  const [currentStep, setCurrentStep] = useState(1);
  const totalSteps = 3;

  // Step 1
  const [groupName, setGroupName] = useState(initialFamilyId || '');
  const needsGroupName = !initialFamilyId;
  const [members, setMembers] = useState<string[]>(['', '']);
  const [memberUpiInputs, setMemberUpiInputs] = useState<string[]>(['', '']);

  // Step 2
  const [shops, setShops] = useState<ShopEntry[]>([{ name: '', baseRent: '' }]);

  // Step 3
  const [expenses, setExpenses] = useState<string[]>([]);
  const [customExpense, setCustomExpense] = useState('');

  // UI
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Member handlers
  const addMember = () => {
    setMembers([...members, '']);
    setMemberUpiInputs([...memberUpiInputs, '']);
  };
  const removeMember = (index: number) => {
    if (members.length <= 2) return;
    setMembers(members.filter((_, i) => i !== index));
    setMemberUpiInputs(memberUpiInputs.filter((_, i) => i !== index));
  };
  const updateMember = (index: number, value: string) => {
    const updated = [...members];
    updated[index] = value;
    setMembers(updated);
  };
  const updateMemberUpi = (index: number, value: string) => {
    const updated = [...memberUpiInputs];
    updated[index] = value;
    setMemberUpiInputs(updated);
  };

  // Shop handlers
  const addShop = () => setShops([...shops, { name: '', baseRent: '' }]);
  const removeShop = (index: number) => {
    if (shops.length <= 1) return;
    setShops(shops.filter((_, i) => i !== index));
  };
  const updateShop = (index: number, field: keyof ShopEntry, value: string) => {
    const updated = [...shops];
    updated[index] = { ...updated[index], [field]: value };
    setShops(updated);
  };

  // Expense handlers
  const toggleExpense = (exp: string) => {
    setExpenses((prev) =>
      prev.includes(exp) ? prev.filter((e) => e !== exp) : [...prev, exp]
    );
  };
  const addCustomExpense = () => {
    const trimmed = customExpense.trim();
    if (trimmed && !expenses.includes(trimmed)) {
      setExpenses([...expenses, trimmed]);
      setCustomExpense('');
    }
  };
  const removeExpense = (exp: string) => {
    setExpenses(expenses.filter((e) => e !== exp));
  };

  // Validation
  const validMembers = members.filter((m) => m.trim().length > 0);
  const validShops = shops.filter((s) => s.name.trim() && Number(s.baseRent) > 0);

  const canProceed = () => {
    switch (currentStep) {
      case 1:
        return validMembers.length >= 2 && (!needsGroupName || groupName.trim().length > 0);
      case 2:
        return validShops.length >= 1;
      case 3:
        return expenses.length >= 1;
      default:
        return false;
    }
  };

  const goNext = () => {
    setError('');
    if (!canProceed()) {
      if (currentStep === 1) {
        setError(
          'Please add at least 2 members' + (needsGroupName ? ' and a group name' : '')
        );
      } else if (currentStep === 2) {
        setError('Please add at least 1 shop with a valid rent');
      } else if (currentStep === 3) {
        setError('Please select or add at least 1 expense category');
      }
      return;
    }
    setCurrentStep((prev) => Math.min(prev + 1, totalSteps));
  };

  const goBack = () => {
    setError('');
    setCurrentStep((prev) => Math.max(prev - 1, 1));
  };

  const handleCompleteSetup = async () => {
    if (!canProceed()) return;
    setSubmitting(true);
    setError('');
    try {
      const finalFamilyId = (needsGroupName ? groupName.trim() : initialFamilyId).toUpperCase();
      const finalMembers = validMembers.map((m) => m.trim());
      const finalExpenses = [...expenses];

      const memberUpiIds: Record<string, string> = {};
      members.forEach((name, idx) => {
        const trimmedName = name.trim();
        const trimmedUpi = (memberUpiInputs[idx] || '').trim();
        if (trimmedName && trimmedUpi) {
          memberUpiIds[trimmedName] = trimmedUpi;
        }
      });

      await api.saveUserSetup(user.id, finalFamilyId, {
        members: finalMembers,
        predefinedExpenses: finalExpenses,
        setupComplete: true,
        memberUpiIds,
      });

      const currentMonth = new Date().toISOString().slice(0, 7);
      for (const shop of validShops) {
        await api.addShop(
          currentMonth,
          {
            name: shop.name.trim(),
            baseRent: Number(shop.baseRent),
          },
          finalFamilyId
        );
      }

      if (needsGroupName) {
        await supabase.auth.updateUser({
          data: { family_id: finalFamilyId },
        });
      }

      onSetupComplete(finalMembers, finalExpenses, finalFamilyId);
    } catch (err: any) {
      console.error('Setup failed:', err);
      setError(err?.message || 'Setup failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const renderProgressBar = () => (
    <View style={styles.progressRow}>
      {[1, 2, 3].map((step) => (
        <React.Fragment key={step}>
          <View
            style={[
              styles.stepCircle,
              step < currentStep
                ? styles.stepDone
                : step === currentStep
                  ? styles.stepActive
                  : styles.stepPending,
            ]}
          >
            {step < currentStep ? (
              <Check size={18} color={colors.white} strokeWidth={3} />
            ) : (
              <Text
                style={[
                  styles.stepNum,
                  step === currentStep ? styles.stepNumActive : styles.stepNumPending,
                ]}
              >
                {step}
              </Text>
            )}
          </View>
          {step < 3 && (
            <View
              style={[
                styles.stepLine,
                step < currentStep ? styles.stepLineDone : styles.stepLinePending,
              ]}
            />
          )}
        </React.Fragment>
      ))}
    </View>
  );

  const renderStep1 = () => (
    <View style={styles.stepContainer}>
      <View style={styles.stepHeader}>
        <View style={[styles.stepIconBox, { backgroundColor: colors.indigo100 }]}>
          <UserPlus size={26} color={colors.indigo600} />
        </View>
        <Text style={styles.stepTitle}>Add Group Members</Text>
        <Text style={styles.stepDesc}>Who shares the rental income? Add at least 2 members.</Text>
      </View>

      {needsGroupName && (
        <View style={styles.fieldGroup}>
          <Text style={styles.fieldLabel}>GROUP NAME</Text>
          <View style={styles.inputWrapper}>
            <Users size={20} color={colors.slate400} style={styles.inputIcon} />
            <TextInput
              style={styles.input}
              placeholder="e.g. Gujjari, Smith Family"
              placeholderTextColor={colors.slate400}
              value={groupName}
              onChangeText={setGroupName}
              autoCapitalize="characters"
            />
          </View>
        </View>
      )}

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>MEMBERS</Text>
        {members.map((member, idx) => (
          <View key={idx} style={styles.memberBlock}>
            <View style={styles.memberRow}>
              <View style={[styles.inputWrapper, { flex: 1 }]}>
                <Text style={styles.indexText}>{idx + 1}</Text>
                <TextInput
                  style={styles.input}
                  placeholder={`Member ${idx + 1} name`}
                  placeholderTextColor={colors.slate400}
                  value={member}
                  onChangeText={(val) => updateMember(idx, val)}
                />
              </View>
              {members.length > 2 && (
                <TouchableOpacity
                  onPress={() => removeMember(idx)}
                  style={styles.deleteIconBtn}
                >
                  <Trash2 size={18} color={colors.rose500} />
                </TouchableOpacity>
              )}
            </View>
            <View style={styles.upiInputRow}>
              <Smartphone size={14} color={colors.slate300} />
              <TextInput
                style={styles.upiInput}
                placeholder="UPI ID (optional, e.g. name@ybl)"
                placeholderTextColor={colors.slate300}
                value={memberUpiInputs[idx] || ''}
                onChangeText={(val) => updateMemberUpi(idx, val)}
                autoCapitalize="none"
              />
            </View>
          </View>
        ))}
      </View>

      <TouchableOpacity onPress={addMember} style={styles.dashedBtn}>
        <Plus size={18} color={colors.slate500} />
        <Text style={styles.dashedBtnText}>Add Another Member</Text>
      </TouchableOpacity>
    </View>
  );

  const renderStep2 = () => (
    <View style={styles.stepContainer}>
      <View style={styles.stepHeader}>
        <View style={[styles.stepIconBox, { backgroundColor: colors.violet100 }]}>
          <Store size={26} color={colors.violet600} />
        </View>
        <Text style={styles.stepTitle}>Add Your Shops</Text>
        <Text style={styles.stepDesc}>Add the rental properties you manage. At least 1 required.</Text>
      </View>

      <View style={styles.fieldGroup}>
        {shops.map((shop, idx) => (
          <View key={idx} style={styles.shopCard}>
            <View style={styles.shopCardHeader}>
              <Text style={styles.shopCardTitle}>SHOP {idx + 1}</Text>
              {shops.length > 1 && (
                <TouchableOpacity onPress={() => removeShop(idx)} style={styles.smallTrash}>
                  <Trash2 size={16} color={colors.rose500} />
                </TouchableOpacity>
              )}
            </View>
            <View style={styles.shopInputsRow}>
              <TextInput
                style={[styles.shopInput, { flex: 2 }]}
                placeholder="Shop Name"
                placeholderTextColor={colors.slate400}
                value={shop.name}
                onChangeText={(val) => updateShop(idx, 'name', val)}
              />
              <View style={[styles.shopRentWrapper, { flex: 1.2 }]}>
                <Text style={styles.rupeePrefix}>₹</Text>
                <TextInput
                  style={styles.shopRentInput}
                  placeholder="Rent"
                  placeholderTextColor={colors.slate400}
                  keyboardType="numeric"
                  value={shop.baseRent}
                  onChangeText={(val) => updateShop(idx, 'baseRent', val)}
                />
              </View>
            </View>
          </View>
        ))}
      </View>

      <TouchableOpacity onPress={addShop} style={styles.dashedBtn}>
        <Plus size={18} color={colors.slate500} />
        <Text style={styles.dashedBtnText}>Add Another Shop</Text>
      </TouchableOpacity>
    </View>
  );

  const renderStep3 = () => (
    <View style={styles.stepContainer}>
      <View style={styles.stepHeader}>
        <View style={[styles.stepIconBox, { backgroundColor: colors.emerald100 }]}>
          <ClipboardList size={26} color={colors.emerald600} />
        </View>
        <Text style={styles.stepTitle}>Expense Categories</Text>
        <Text style={styles.stepDesc}>Pick or create your common expense categories.</Text>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>SUGGESTIONS — TAP TO ADD</Text>
        <View style={styles.chipsWrap}>
          {EXPENSE_SUGGESTIONS.map((exp) => {
            const selected = expenses.includes(exp);
            return (
              <TouchableOpacity
                key={exp}
                activeOpacity={0.8}
                onPress={() => toggleExpense(exp)}
                style={[styles.chip, selected && styles.chipSelected]}
              >
                <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                  {selected ? '✓ ' : '+ '}
                  {exp}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>ADD CUSTOM</Text>
        <View style={styles.customExpenseRow}>
          <TextInput
            style={[styles.shopInput, { flex: 1, height: 48 }]}
            placeholder="e.g. Security Guard, Pest Control"
            placeholderTextColor={colors.slate400}
            value={customExpense}
            onChangeText={setCustomExpense}
            onSubmitEditing={addCustomExpense}
          />
          <TouchableOpacity
            onPress={addCustomExpense}
            disabled={!customExpense.trim()}
            style={[styles.addCustomBtn, !customExpense.trim() && { opacity: 0.4 }]}
          >
            <Plus size={16} color={colors.white} />
            <Text style={styles.addCustomBtnText}>Add</Text>
          </TouchableOpacity>
        </View>
      </View>

      {expenses.length > 0 && (
        <View style={styles.fieldGroup}>
          <Text style={styles.fieldLabel}>SELECTED ({expenses.length})</Text>
          <View style={styles.chipsWrap}>
            {expenses.map((exp) => (
              <View key={exp} style={styles.selectedBadge}>
                <Text style={styles.selectedBadgeText}>{exp}</Text>
                <TouchableOpacity onPress={() => removeExpense(exp)}>
                  <Trash2 size={14} color={colors.indigo400} />
                </TouchableOpacity>
              </View>
            ))}
          </View>
        </View>
      )}

      <View style={styles.summaryCard}>
        <View style={styles.summaryHeader}>
          <Sparkles size={14} color={colors.amber400} />
          <Text style={styles.summaryTitle}>SETUP SUMMARY</Text>
        </View>
        <View style={styles.summaryRows}>
          {needsGroupName && (
            <View style={styles.summaryRow}>
              <Text style={styles.summaryKey}>Group</Text>
              <Text style={styles.summaryVal}>{groupName || '—'}</Text>
            </View>
          )}
          <View style={styles.summaryRow}>
            <Text style={styles.summaryKey}>Members</Text>
            <Text style={styles.summaryVal} numberOfLines={2}>
              {validMembers.join(', ') || '—'}
            </Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryKey}>Shops</Text>
            <Text style={styles.summaryVal} numberOfLines={2}>
              {validShops.map((s) => s.name.trim()).join(', ') || '—'}
            </Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryKey}>Expenses</Text>
            <Text style={styles.summaryVal} numberOfLines={2}>
              {expenses.join(', ') || '—'}
            </Text>
          </View>
        </View>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={[styles.card, cardShadow]}>
            <View style={styles.header}>
              <View style={styles.logoRing}>
                <View style={styles.logoBadge}>
                  <Building2 size={26} color={colors.white} strokeWidth={2.5} />
                </View>
              </View>
              <Text style={styles.mainTitle}>Set Up Your Rental Group</Text>
              <Text style={styles.stepCount}>
                Step {currentStep} of {totalSteps}
              </Text>
            </View>

            <View style={styles.body}>
              {renderProgressBar()}

              {!!error && (
                <View style={styles.errorBox}>
                  <Text style={styles.errorText}>{error}</Text>
                </View>
              )}

              {currentStep === 1 && renderStep1()}
              {currentStep === 2 && renderStep2()}
              {currentStep === 3 && renderStep3()}

              <View style={styles.navRow}>
                {currentStep > 1 ? (
                  <TouchableOpacity onPress={goBack} style={styles.backBtn}>
                    <ArrowLeft size={18} color={colors.slate600} />
                    <Text style={styles.backBtnText}>Back</Text>
                  </TouchableOpacity>
                ) : onLogout ? (
                  <TouchableOpacity onPress={onLogout} style={styles.backBtn}>
                    <ArrowLeft size={18} color={colors.slate600} />
                    <Text style={styles.backBtnText}>Back</Text>
                  </TouchableOpacity>
                ) : null}

                {currentStep < totalSteps ? (
                  <TouchableOpacity
                    onPress={goNext}
                    disabled={!canProceed()}
                    style={[styles.nextBtn, !canProceed() && { opacity: 0.4 }]}
                  >
                    <Text style={styles.nextBtnText}>Next</Text>
                    <ArrowRight size={18} color={colors.white} />
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    onPress={handleCompleteSetup}
                    disabled={submitting || !canProceed()}
                    style={[
                      styles.completeBtn,
                      (submitting || !canProceed()) && { opacity: 0.5 },
                    ]}
                  >
                    {submitting ? (
                      <>
                        <ActivityIndicator color={colors.white} size="small" />
                        <Text style={styles.nextBtnText}>Setting up...</Text>
                      </>
                    ) : (
                      <>
                        <Sparkles size={18} color={colors.white} />
                        <Text style={styles.nextBtnText}>Complete Setup</Text>
                      </>
                    )}
                  </TouchableOpacity>
                )}
              </View>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.slate50 },
  scrollContent: { flexGrow: 1, justifyContent: 'center', padding: 16 },
  card: {
    backgroundColor: colors.white,
    borderRadius: 36,
    borderWidth: 1,
    borderColor: colors.slate100,
    overflow: 'hidden',
  },
  header: {
    alignItems: 'center',
    paddingTop: 28,
    paddingBottom: 14,
    paddingHorizontal: 20,
  },
  logoRing: {
    padding: 4,
    borderRadius: 20,
    backgroundColor: colors.indigo50,
    marginBottom: 12,
  },
  logoBadge: {
    padding: 12,
    backgroundColor: colors.indigo600,
    borderRadius: 16,
  },
  mainTitle: { fontSize: 20, fontWeight: '900', color: colors.slate900, marginBottom: 4 },
  stepCount: { fontSize: 12, fontWeight: '600', color: colors.slate400 },
  body: { paddingHorizontal: 20, paddingBottom: 28 },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
    gap: 8,
  },
  stepCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepDone: { backgroundColor: colors.emerald500 },
  stepActive: { backgroundColor: colors.indigo600 },
  stepPending: {
    backgroundColor: colors.slate100,
    borderWidth: 1,
    borderColor: colors.slate200,
  },
  stepNum: { fontSize: 14, fontWeight: '700' },
  stepNumActive: { color: colors.white },
  stepNumPending: { color: colors.slate400 },
  stepLine: { width: 44, height: 4, borderRadius: 2 },
  stepLineDone: { backgroundColor: colors.emerald400 },
  stepLinePending: { backgroundColor: colors.slate200 },
  errorBox: {
    marginBottom: 14,
    padding: 12,
    backgroundColor: colors.rose50,
    borderColor: colors.rose100,
    borderWidth: 1,
    borderRadius: 12,
  },
  errorText: { color: colors.rose600, fontSize: 13, fontWeight: '700' },
  stepContainer: { gap: 16 },
  stepHeader: { alignItems: 'center', marginBottom: 6 },
  stepIconBox: { padding: 12, borderRadius: 16, marginBottom: 12 },
  stepTitle: { fontSize: 22, fontWeight: '900', color: colors.slate900 },
  stepDesc: { fontSize: 13, color: colors.slate500, textAlign: 'center', marginTop: 4 },
  fieldGroup: { gap: 10 },
  fieldLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.slate400,
    letterSpacing: 1.2,
    marginLeft: 4,
  },
  memberBlock: { gap: 8 },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.slate50,
    borderWidth: 2,
    borderColor: colors.slate100,
    borderRadius: 16,
    height: 52,
    paddingHorizontal: 14,
  },
  inputIcon: { marginRight: 10 },
  indexText: { color: colors.slate300, fontWeight: '700', fontSize: 14, marginRight: 10 },
  input: { flex: 1, fontSize: 15, fontWeight: '700', color: colors.slate700 },
  deleteIconBtn: {
    padding: 12,
    backgroundColor: colors.rose50,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.rose100,
  },
  upiInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginLeft: 4,
    backgroundColor: colors.slate50,
    borderWidth: 1,
    borderColor: colors.slate100,
    borderRadius: 12,
    height: 40,
    paddingHorizontal: 12,
  },
  upiInput: { flex: 1, fontSize: 13, fontWeight: '500', color: colors.slate600 },
  dashedBtn: {
    height: 48,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.slate200,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  dashedBtnText: { fontSize: 14, fontWeight: '700', color: colors.slate400 },
  shopCard: {
    backgroundColor: colors.slate50,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.slate100,
    gap: 10,
  },
  shopCardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  shopCardTitle: { fontSize: 10, fontWeight: '700', color: colors.slate400, letterSpacing: 1 },
  smallTrash: { padding: 4 },
  shopInputsRow: { flexDirection: 'row', gap: 10 },
  shopInput: {
    height: 46,
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors.slate100,
    borderRadius: 12,
    paddingHorizontal: 12,
    fontSize: 14,
    fontWeight: '700',
    color: colors.slate700,
  },
  shopRentWrapper: {
    height: 46,
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors.slate100,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
  },
  rupeePrefix: { fontSize: 15, fontWeight: '700', color: colors.slate400, marginRight: 4 },
  shopRentInput: { flex: 1, fontSize: 14, fontWeight: '700', color: colors.slate700 },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: colors.slate100,
    borderWidth: 1,
    borderColor: colors.slate200,
  },
  chipSelected: { backgroundColor: colors.emerald500, borderColor: colors.emerald500 },
  chipText: { fontSize: 13, fontWeight: '700', color: colors.slate500 },
  chipTextSelected: { color: colors.white },
  customExpenseRow: { flexDirection: 'row', gap: 8 },
  addCustomBtn: {
    height: 48,
    paddingHorizontal: 16,
    backgroundColor: colors.emerald600,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  addCustomBtnText: { color: colors.white, fontWeight: '700', fontSize: 13 },
  selectedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.indigo50,
    borderColor: colors.indigo100,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
  },
  selectedBadgeText: { fontSize: 13, fontWeight: '700', color: colors.indigo700 },
  summaryCard: {
    backgroundColor: colors.slate900,
    borderRadius: 18,
    padding: 18,
    marginTop: 8,
  },
  summaryHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14 },
  summaryTitle: { fontSize: 11, fontWeight: '700', color: colors.slate400, letterSpacing: 1.2 },
  summaryRows: { gap: 10 },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  summaryKey: { fontSize: 13, color: colors.slate400 },
  summaryVal: { fontSize: 13, fontWeight: '700', color: colors.white, flex: 1, textAlign: 'right' },
  navRow: { flexDirection: 'row', gap: 10, marginTop: 26 },
  backBtn: {
    flex: 1,
    height: 52,
    backgroundColor: colors.slate100,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  backBtnText: { fontSize: 15, fontWeight: '700', color: colors.slate600 },
  nextBtn: {
    flex: 2,
    height: 52,
    backgroundColor: colors.slate900,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  completeBtn: {
    flex: 2,
    height: 52,
    backgroundColor: colors.indigo600,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  nextBtnText: { fontSize: 15, fontWeight: '700', color: colors.white },
});

export default SetupScreen;

