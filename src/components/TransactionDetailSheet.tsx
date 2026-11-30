import * as Haptics from 'expo-haptics';
import { ArrowLeftRight, Check, ChevronDown, ChevronUp, EyeOff, MessageSquareText, Sparkles } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { Pressable, Switch, TextInput, View } from 'react-native';

import {
  getAllCategories,
  getRawMessageSnippet,
  type TransactionDetailItem,
  updateTransactionDetails,
} from '@/db/queries';
import type { CategoryRow } from '@/db/schema';
import type { SelfTransferStatus } from '@/parser';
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
  const [selfTransferStatus, setSelfTransferStatus] = useState<SelfTransferStatus>('none');
  const [learnRule, setLearnRule] = useState(true);
  const [showRaw, setShowRaw] = useState(false);
  const [lazyRaw, setLazyRaw] = useState<{
    sender: string;
    body: string;
    source: 'sms' | 'mms' | 'notification';
  } | null>(null);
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
      setSelfTransferStatus(transaction.selfTransferStatus ?? 'none');
      setLearnRule(true);
      setShowRaw(false);
      setLazyRaw(null);
    }
  }, [transaction]);

  useEffect(() => {
    if (!visible || !transaction || transaction.rawBody || !transaction.rawMessageId) {
      return;
    }
    let cancelled = false;
    getRawMessageSnippet(transaction.rawMessageId)
      .then((snippet) => {
        if (!cancelled && snippet) {
          setLazyRaw(snippet);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [visible, transaction]);

  if (!transaction) {
    return null;
  }

  const rawBody = transaction.rawBody ?? lazyRaw?.body ?? null;
  const rawSender = transaction.rawSender ?? lazyRaw?.sender ?? null;
  const rawSource = transaction.rawSource ?? lazyRaw?.source ?? null;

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
          selfTransferStatus,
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
      <View className="pb-4">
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
        <View className="mt-2.5 flex-row flex-wrap gap-1.5">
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

      <View className="mt-4">
        <AppText variant="label" colorRole="secondary" className="mb-2">
          CATEGORY
        </AppText>
        <View className="flex-row flex-wrap gap-2">
          {categories.map((cat) => {
            const active = selectedCatId === cat.id;
            return (
              <Pressable
                key={cat.id}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setSelectedCatId(cat.id);
                }}
                className="flex-row items-center gap-1.5 rounded-xl border px-2.5 py-1.5"
                style={{
                  backgroundColor: active
                    ? `${cat.color}1F`
                    : theme.colors.surfaceElevated,
                  borderColor: active ? cat.color : theme.colors.border,
                }}>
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
          <View className="mt-2.5 flex-row items-center justify-between gap-3 rounded-xl bg-accentMuted px-3 py-2.5">
            <View className="flex-1 flex-row items-center gap-2.5">
              <Sparkles size={15} color={theme.colors.primary} />
              <AppText variant="caption" weight="500" className="flex-1">
                Always use this category for {transaction.merchant}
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

      <View className="mt-4">
        <AppText variant="label" colorRole="secondary" className="mb-2">
          SELF TRANSFER
        </AppText>
        <View className="flex-row gap-2">
          <Pressable
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              setSelfTransferStatus('confirmed');
              setIsExcluded(true);
              const transferCat = categories.find((c) => c.name.toLowerCase() === 'transfer');
              if (transferCat) setSelectedCatId(transferCat.id);
            }}
            className={`flex-1 flex-row items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 ${
              selfTransferStatus === 'confirmed'
                ? 'border-accent bg-accentMuted'
                : 'border-border bg-elevated'
            }`}>
            <ArrowLeftRight
              size={14}
              color={
                selfTransferStatus === 'confirmed'
                  ? theme.colors.primary
                  : theme.colors.textSecondary
              }
            />
            <AppText
              variant="caption"
              weight="600"
              colorRole={selfTransferStatus === 'confirmed' ? 'accent' : 'secondary'}>
              Self Transfer
            </AppText>
          </Pressable>

          <Pressable
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              setSelfTransferStatus('not_self_transfer');
              setIsExcluded(false);
            }}
            className={`flex-1 flex-row items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 ${
              selfTransferStatus === 'not_self_transfer'
                ? 'border-positive bg-positiveMuted'
                : 'border-border bg-elevated'
            }`}>
            <Check
              size={14}
              color={
                selfTransferStatus === 'not_self_transfer'
                  ? theme.colors.positive
                  : theme.colors.textSecondary
              }
            />
            <AppText
              variant="caption"
              weight="600"
              colorRole={selfTransferStatus === 'not_self_transfer' ? 'positive' : 'secondary'}>
              Not Self Transfer
            </AppText>
          </Pressable>
        </View>
      </View>

      <View className="mt-4">
        <AppText variant="label" colorRole="secondary" className="mb-2">
          ANALYTICS & EXCLUSION
        </AppText>
        <View className="flex-row items-center justify-between gap-3 rounded-xl border border-border bg-elevated px-3 py-2.5">
          <View className="flex-1 flex-row items-center gap-2.5">
            <EyeOff size={16} color={theme.colors.textSecondary} />
            <View className="flex-1">
              <AppText variant="body" weight="500">
                Exclude from Analytics
              </AppText>
              <AppText variant="caption" colorRole="secondary">
                Ignore self-transfers, splits, or refunds in spend totals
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

      <View className="mt-4">
        <AppText variant="label" colorRole="secondary" className="mb-2">
          PERSONAL NOTE
        </AppText>
        <TextInput
          value={notes}
          onChangeText={setNotes}
          placeholder="Add a note (e.g., Team lunch split, reimbursed)..."
          placeholderTextColor={theme.colors.textMuted}
          multiline
          className="min-h-[76px] rounded-xl border border-border bg-elevated px-3 py-2.5 text-[14px] text-fg"
          style={{ textAlignVertical: 'top' }}
        />
      </View>

      {rawBody ? (
        <View className="mt-4">
          <Pressable
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              setShowRaw((prev) => !prev);
            }}
            className="rounded-xl border border-border bg-elevated p-3">
            <View className="flex-row items-center justify-between gap-2">
              <View className="flex-row flex-wrap items-center gap-2">
                <MessageSquareText size={15} color={theme.colors.textSecondary} />
                <AppText variant="body" weight="500">
                  View Original {rawSource === 'notification' ? 'Notification' : 'SMS'}
                </AppText>
                <Badge label={rawSender ?? 'Raw'} tone="neutral" />
              </View>
              {showRaw ? (
                <ChevronUp size={16} color={theme.colors.textMuted} />
              ) : (
                <ChevronDown size={16} color={theme.colors.textMuted} />
              )}
            </View>

            {showRaw ? (
              <View className="mt-2.5 rounded-lg border border-border bg-surface p-2.5">
                <AppText variant="mono" colorRole="secondary" selectable>
                  {rawBody}
                </AppText>
              </View>
            ) : (
              <AppText variant="caption" colorRole="muted" className="mt-1">
                Tap to inspect raw on-device message payload
              </AppText>
            )}
          </Pressable>
        </View>
      ) : null}

      <View className="mt-5 mb-1.5">
        <Button label="Save Changes" onPress={handleSave} loading={saving} fullWidth />
      </View>
    </Sheet>
  );
}
