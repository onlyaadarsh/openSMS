import * as Haptics from 'expo-haptics';
import { ArrowLeft } from 'lucide-react-native';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText, Button, Card, CategoryIcon } from '@/components';
import { getAllCategories, updateCategoryBudget } from '@/db';
import type { CategoryRow } from '@/db/schema';
import { useAppStore } from '@/store';
import { useTheme } from '@/theme';
import { formatCurrency } from '@/utils/currency';
import { navigateBackSafe } from '@/utils/navigation';

export default function BudgetsSettingsScreen() {
  const { theme } = useTheme();
  const bumpDataVersion = useAppStore((s) => s.bumpDataVersion);

  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);

  useEffect(() => {
    getAllCategories()
      .then((cats) => {
        const spendCats = cats.filter((c) => c.name !== 'Salary' && c.name !== 'Transfer');
        setCategories(spendCats);
        const init: Record<number, string> = {};
        for (const c of spendCats) {
          init[c.id] = String(Math.round(c.monthlyBudget || 0));
        }
        setDrafts(init);
      })
      .catch(() => {});
  }, []);

  const totalDraftBudget = useMemo(
    () =>
      categories.reduce((sum, c) => {
        const val = Number.parseFloat(drafts[c.id] || '0');
        return sum + (Number.isFinite(val) ? Math.max(0, val) : 0);
      }, 0),
    [categories, drafts]
  );

  const handleSave = async () => {
    setSaving(true);
    try {
      for (const c of categories) {
        const val = Number.parseFloat(drafts[c.id] || '0');
        if (Number.isFinite(val)) {
          await updateCategoryBudget(c.id, val);
        }
      }
      bumpDataVersion();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setSavedBanner(true);
      setTimeout(() => setSavedBanner(false), 2200);
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-bg">
      <View className="flex-row items-center gap-3 border-b border-border px-4 py-3">
        <Pressable
          onPress={navigateBackSafe}
          hitSlop={10}
          className="h-9 w-9 items-center justify-center rounded-full border border-border bg-surface active:opacity-75">
          <ArrowLeft size={18} color={theme.colors.text} />
        </Pressable>
        <AppText variant="subtitle" weight="700">
          Budgets
        </AppText>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 16, gap: 14 }}>
        <Card elevated padding="md" className="gap-1">
          <AppText variant="label" colorRole="secondary">
            TOTAL MONTHLY BUDGET
          </AppText>
          <AppText variant="hero" tabular style={{ fontSize: 28, lineHeight: 34 }}>
            {formatCurrency(totalDraftBudget, { decimals: 0 })}
          </AppText>
          <AppText variant="caption" colorRole="muted">
            Combined limit across active spend categories (0 = unbudgeted).
          </AppText>
        </Card>

        {savedBanner ? (
          <Card padding="sm" className="border-accent bg-accentMuted">
            <AppText variant="caption" colorRole="accent" weight="600">
              Budgets saved and updated across Analytics.
            </AppText>
          </Card>
        ) : null}

        <Card padding="md" className="gap-2.5">
          {categories.map((cat) => (
            <View
              key={cat.id}
              className="flex-row items-center justify-between rounded-xl border border-border bg-elevated px-3 py-2.5">
              <View className="flex-row items-center gap-2.5">
                <View
                  className="h-8 w-8 items-center justify-center rounded-lg"
                  style={{ backgroundColor: `${cat.color}1A` }}>
                  <CategoryIcon name={cat.icon} size={16} color={cat.color} />
                </View>
                <View>
                  <AppText variant="body" weight="600">
                    {cat.name}
                  </AppText>
                  <AppText variant="caption" colorRole="muted" tabular>
                    Saved: {formatCurrency(cat.monthlyBudget, { decimals: 0 })}
                  </AppText>
                </View>
              </View>

              <TextInput
                value={drafts[cat.id] ?? '0'}
                onChangeText={(txt) =>
                  setDrafts((prev) => ({
                    ...prev,
                    [cat.id]: txt.replace(/[^0-9]/g, ''),
                  }))
                }
                keyboardType="numeric"
                className="h-[38px] w-24 rounded-lg border border-border bg-surface px-2.5 text-right text-[14px] font-semibold text-fg"
              />
            </View>
          ))}

          <Button
            label="Save Budgets"
            onPress={handleSave}
            loading={saving}
            fullWidth
            className="mt-2"
          />
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}
