import * as Haptics from 'expo-haptics';
import { Check, EyeOff, MessageSquareText, Sparkles } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Switch, TextInput, View } from 'react-native';

import {
  getAllCategories,
  type TransactionDetailItem,
  updateTransactionDetails,
} from '@/db/queries';
import type { CategoryRow } from '@/db/schema';
import { useAppStore } from '@/store';
import { useTheme } from '@/theme';
import { formatCurrency } from '@/utils/currency';
import { formatFullDate } from '@/utils/date';

import { AppText, Badge, Button, CategoryIcon, Sheet } from './ui';

interface TransactionDetailSheetProps {
  transaction: TransactionDetailItem | null;
  visible: boolean;
  onClose: () => void;
}

export function TransactionDetailSheet({
  transaction,
  visible,
  onClose,
}: TransactionDetailSheetProps) {
  const { theme } = useTheme();
  const bumpDataVersion = useAppStore((s) => s.bumpDataVersion);

  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [selectedCatId, setSelectedCatId] = useState<number | null>(null);
  const [notes, setNotes] = useState('');
  const [isExcluded, setIsExcluded] = useState(false);
  const [learnRule, setLearnRule] = useState(true);
  const [showRaw, setShowRaw] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible) {
      getAllCategories().then(setCategories).catch(() => {});
    }
  }, [visible]);

  useEffect(() => {
    if (transaction) {
      setSelectedCatId(transaction.categoryId);
      setNotes(transaction.notes ?? '');
      setIsExcluded(transaction.isExcluded);
      setLearnRule(true);
      setShowRaw(false);
    }
  }, [transaction]);

  if (!transaction) {
    return null;
  }

  const categoryChanged = selectedCatId !== transaction.categoryId && selectedCatId !== null;

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateTransactionDetails(
        transaction.id,
        {
          categoryId: selectedCatId,
          notes: notes.trim() || null,
          isExcluded,
        },
        categoryChanged && learnRule && selectedCatId
          ? { merchant: transaction.merchant, categoryId: selectedCatId }
          : undefined
      );
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      bumpDataVersion();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={transaction.merchant}
      subtitle={formatFullDate(transaction.timestamp)}>
      <View style={styles.heroAmountRow}>
        <AppText
          variant="hero"
          tabular
          style={{
            color:
              transaction.type === 'credit' ? theme.colors.positive : theme.colors.text,
          }}>
          {formatCurrency(transaction.amount, {
            currency: transaction.currency,
            showSign: true,
            type: transaction.type,
          })}
        </AppText>
        <View style={styles.metaBadges}>
          <Badge label={transaction.paymentMethod} tone="accent" />
          <Badge
            label={`${transaction.bankName}${
              transaction.accountLast4 !== '0000' ? ` ••${transaction.accountLast4}` : ''
            }`}
            tone="neutral"
          />
          {transaction.referenceId ? (
            <Badge label={`Ref ${transaction.referenceId}`} tone="neutral" />
          ) : null}
        </View>
      </View>

      <View style={styles.section}>
        <AppText variant="label" colorRole="secondary" style={styles.sectionTitle}>
          CATEGORY
        </AppText>
        <View style={styles.catGrid}>
          {categories.map((cat) => {
            const active = selectedCatId === cat.id;
            return (
              <Pressable
                key={cat.id}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setSelectedCatId(cat.id);
                }}
                style={[
                  styles.catChip,
                  {
                    backgroundColor: active
                      ? `${cat.color}1F`
                      : theme.colors.surfaceElevated,
                    borderColor: active ? cat.color : theme.colors.border,
                  },
                ]}>
                <CategoryIcon name={cat.icon} size={14} color={cat.color} />
                <AppText
                  variant="caption"
                  weight={active ? '600' : '500'}
                  style={{ color: active ? theme.colors.text : theme.colors.textSecondary }}>
                  {cat.name}
                </AppText>
                {active ? <Check size={12} color={cat.color} /> : null}
              </Pressable>
            );
          })}
        </View>

        {categoryChanged ? (
          <View
            style={[
              styles.switchRow,
              {
                backgroundColor: theme.colors.primaryMuted,
                borderColor: 'transparent',
                marginTop: 10,
              },
            ]}>
            <View style={styles.switchLabelWrap}>
              <Sparkles size={15} color={theme.colors.primary} />
              <AppText variant="caption" weight="500" style={{ flex: 1 }}>
                Auto-assign this category for future &quot;{transaction.merchant}&quot; alerts
              </AppText>
            </View>
            <Switch
              value={learnRule}
              onValueChange={setLearnRule}
              trackColor={{ false: theme.colors.borderStrong, true: theme.colors.primary }}
            />
          </View>
        ) : null}
      </View>

      <View style={styles.section}>
        <AppText variant="label" colorRole="secondary" style={styles.sectionTitle}>
          ANALYTICS & EXCLUSION
        </AppText>
        <View
          style={[
            styles.switchRow,
            {
              backgroundColor: theme.colors.surfaceElevated,
              borderColor: theme.colors.border,
            },
          ]}>
          <View style={styles.switchLabelWrap}>
            <EyeOff size={16} color={theme.colors.textSecondary} />
            <View style={{ flex: 1 }}>
              <AppText variant="body" weight="500">
                Exclude from Analytics
              </AppText>
              <AppText variant="caption" colorRole="secondary">
                Useful for self-transfers, splits, or reimbursed expenses
              </AppText>
            </View>
          </View>
          <Switch
            value={isExcluded}
            onValueChange={(val) => {
              Haptics.selectionAsync().catch(() => {});
              setIsExcluded(val);
            }}
            trackColor={{ false: theme.colors.borderStrong, true: theme.colors.primary }}
          />
        </View>
      </View>

      <View style={styles.section}>
        <AppText variant="label" colorRole="secondary" style={styles.sectionTitle}>
          PERSONAL NOTE
        </AppText>
        <TextInput
          value={notes}
          onChangeText={setNotes}
          placeholder="Add a note (e.g., Team lunch split, reimbursed)..."
          placeholderTextColor={theme.colors.textMuted}
          multiline
          style={[
            styles.noteInput,
            {
              backgroundColor: theme.colors.surfaceElevated,
              borderColor: theme.colors.border,
              color: theme.colors.text,
            },
          ]}
        />
      </View>

      {transaction.rawBody ? (
        <View style={styles.section}>
          <Pressable
            onPress={() => setShowRaw((prev) => !prev)}
            style={[
              styles.rawToggle,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderColor: theme.colors.border,
              },
            ]}>
            <View style={styles.rawHeader}>
              <MessageSquareText size={15} color={theme.colors.textSecondary} />
              <AppText variant="body" weight="500">
                Original {transaction.rawSource === 'notification' ? 'Notification' : 'SMS'} Text
              </AppText>
              <Badge label={transaction.rawSender ?? 'Raw'} tone="neutral" />
            </View>
            {showRaw ? (
              <AppText
                variant="mono"
                colorRole="secondary"
                style={{ marginTop: 10 }}>
                {transaction.rawBody}
              </AppText>
            ) : (
              <AppText variant="caption" colorRole="muted" style={{ marginTop: 4 }}>
                Tap to inspect raw on-device message payload
              </AppText>
            )}
          </Pressable>
        </View>
      ) : null}

      <View style={styles.footer}>
        <Button label="Save Changes" onPress={handleSave} loading={saving} fullWidth />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  heroAmountRow: {
    paddingBottom: 16,
  },
  metaBadges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 10,
  },
  section: {
    marginTop: 16,
  },
  sectionTitle: {
    marginBottom: 8,
  },
  catGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  catChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    gap: 12,
  },
  switchLabelWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  noteInput: {
    minHeight: 76,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    textAlignVertical: 'top',
  },
  rawToggle: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  rawHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  footer: {
    marginTop: 22,
    marginBottom: 6,
  },
});
