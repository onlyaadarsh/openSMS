import { InsightsSummary, MerchantSummary, RecurringSubscriptionItem, SpendChannelBreakdownItem } from "@/db";
import { PRESET_HEADING_LABEL, PRESET_LABEL } from "@/shared/constants";
import { DateRangePreset } from "@/store";
import { formatCurrency } from "@/utils/currency";
import { formatShortDate } from "@/utils/date";
import * as Haptics from 'expo-haptics';
import { CalendarClock, ChevronRight, CreditCard, Layers, Repeat, Store } from "lucide-react-native";
import { memo, useMemo } from "react";
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native";
import { AppText, Badge, Card } from "../ui";

export const LedgerInsightsView = memo(function LedgerInsightsView({
    insights,
    isLoading,
    datePreset,
    primaryColor,
    mutedColor,
    onSelectMerchant,
    onSelectSubscription,
    onSelectChannel,
    onSelectCcRepayments,
}: {
    insights: InsightsSummary;
    isLoading: boolean;
    datePreset: DateRangePreset;
    primaryColor: string;
    mutedColor: string;
    onSelectMerchant: (m: MerchantSummary) => void;
    onSelectSubscription: (s: RecurringSubscriptionItem) => void;
    onSelectChannel: (ch: SpendChannelBreakdownItem) => void;
    onSelectCcRepayments: () => void;
}) {
    const spendChannels = insights.spendChannels ?? [];
    const ccRepaidTotal = insights.creditCardRepaymentsTotal ?? 0;
    const ccRepaidCount = insights.creditCardRepaymentsCount ?? 0;
    const monthlySubEstimate = useMemo(
        () =>
            insights.recurringSubscriptions.reduce((sum, s) => {
                if (s.cadenceLabel === 'Yearly') return sum + s.estimatedAmount / 12;
                if (s.cadenceLabel === 'Quarterly') return sum + s.estimatedAmount / 3;
                if (s.cadenceLabel === 'Weekly') return sum + s.estimatedAmount * 4.33;
                return sum + s.estimatedAmount;
            }, 0),
        [insights.recurringSubscriptions]
    );

    if (
        isLoading &&
        insights.topMerchants.length === 0 &&
        insights.recurringSubscriptions.length === 0 &&
        insights.categoryComparisons.length === 0 &&
        spendChannels.length === 0
    ) {
        return (
            <View className="flex-1 items-center justify-center">
                <ActivityIndicator size="small" color={mutedColor} />
            </View>
        );
    }

    return (
        <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 28, gap: 14 }}>
            {/* Credit Card Bills & Online Spend Channels */}
            <Card padding="md">
                <View className="flex-row items-center justify-between gap-2">
                    <View className="flex-row items-center gap-2">
                        <Layers size={16} color={primaryColor} />
                        <AppText variant="label" colorRole="secondary">
                            CREDIT CARD & ONLINE SPEND
                        </AppText>
                    </View>
                    <Badge label={PRESET_LABEL[datePreset]} tone="neutral" />
                </View>

                {spendChannels.length > 0 ? (
                    <View className="mt-2.5">
                        {spendChannels.map((ch, idx) => (
                            <Pressable
                                key={ch.key}
                                onPress={() => {
                                    Haptics.selectionAsync().catch(() => { });
                                    onSelectChannel(ch);
                                }}
                                className={`flex-row items-center justify-between gap-3 py-3 active:opacity-75 ${idx < spendChannels.length - 1 || ccRepaidCount > 0
                                    ? 'border-b border-border'
                                    : ''
                                    }`}>
                                <View className="flex-1 flex-row items-center gap-2.5">
                                    <View
                                        className="h-2.5 w-2.5 rounded-full"
                                        style={{ backgroundColor: ch.color }}
                                    />
                                    <View className="flex-1">
                                        <AppText variant="body" weight="600">
                                            {ch.label}
                                        </AppText>
                                        <AppText variant="caption" colorRole="secondary" numberOfLines={1}>
                                            {ch.count} txn{ch.count > 1 ? 's' : ''} · {ch.sharePercent}% · {ch.subtitle}
                                        </AppText>
                                    </View>
                                </View>
                                <View className="flex-row items-center gap-1.5">
                                    <AppText variant="body" weight="600" tabular>
                                        {formatCurrency(ch.totalSpent, { decimals: 0 })}
                                    </AppText>
                                    <ChevronRight size={15} color={mutedColor} />
                                </View>
                            </Pressable>
                        ))}

                        {ccRepaidCount > 0 ? (
                            <Pressable
                                onPress={() => {
                                    Haptics.selectionAsync().catch(() => { });
                                    onSelectCcRepayments();
                                }}
                                className="flex-row items-center justify-between gap-3 pt-3 pb-1 active:opacity-75">
                                <View className="flex-1 flex-row items-center gap-2.5">
                                    <CreditCard size={14} color={primaryColor} />
                                    <View className="flex-1">
                                        <AppText variant="caption" weight="600" colorRole="secondary">
                                            Card Bill Payments Confirmed
                                        </AppText>
                                        <AppText variant="caption" colorRole="muted">
                                            {ccRepaidCount} credit card repayment receipt{ccRepaidCount > 1 ? 's' : ''}
                                        </AppText>
                                    </View>
                                </View>
                                <View className="flex-row items-center gap-1.5">
                                    <AppText variant="caption" weight="700" colorRole="accent" tabular>
                                        {formatCurrency(ccRepaidTotal, { decimals: 0 })}
                                    </AppText>
                                    <ChevronRight size={14} color={mutedColor} />
                                </View>
                            </Pressable>
                        ) : null}
                    </View>
                ) : (
                    <AppText variant="caption" colorRole="secondary" className="mt-2.5">
                        No transactions tracked in {PRESET_LABEL[datePreset].toLowerCase()}.
                    </AppText>
                )}
            </Card>

            {/* Top Merchants */}
            <Card padding="md">
                <View className="flex-row items-center justify-between gap-2">
                    <View className="flex-row items-center gap-2">
                        <Store size={16} color={primaryColor} />
                        <AppText variant="label" colorRole="secondary">
                            TOP MERCHANTS ({PRESET_HEADING_LABEL[datePreset]})
                        </AppText>
                    </View>
                    <AppText variant="caption" colorRole="muted">
                        Tap to view
                    </AppText>
                </View>

                {insights.topMerchants.length > 0 ? (
                    <View className="mt-2.5">
                        {insights.topMerchants.map((m, idx) => (
                            <Pressable
                                key={m.merchant}
                                onPress={() => {
                                    Haptics.selectionAsync().catch(() => { });
                                    onSelectMerchant(m);
                                }}
                                className={`flex-row items-center justify-between gap-3 py-3 active:opacity-75 ${idx < insights.topMerchants.length - 1 ? 'border-b border-border' : ''
                                    }`}>
                                <View className="flex-1">
                                    <AppText variant="body" weight="600" numberOfLines={1}>
                                        {idx + 1}. {m.merchant}
                                    </AppText>
                                    <AppText variant="caption" colorRole="secondary">
                                        {m.count} transaction{m.count > 1 ? 's' : ''}
                                        {m.categoryName ? ` · ${m.categoryName}` : ''}
                                    </AppText>
                                </View>
                                <View className="flex-row items-center gap-1.5">
                                    <AppText variant="body" weight="600" tabular>
                                        {formatCurrency(m.totalSpent, { decimals: 0 })}
                                    </AppText>
                                    <ChevronRight size={15} color={mutedColor} />
                                </View>
                            </Pressable>
                        ))}
                    </View>
                ) : (
                    <AppText variant="caption" colorRole="secondary" className="mt-2.5">
                        No debit transactions tracked in this period.
                    </AppText>
                )}
            </Card>

            {/* Subscriptions */}
            <Card padding="md">
                <View className="flex-row items-center justify-between gap-2">
                    <View className="flex-row items-center gap-2">
                        <Repeat size={16} color={primaryColor} />
                        <AppText variant="label" colorRole="secondary">
                            SUBSCRIPTIONS
                        </AppText>
                    </View>
                    {insights.recurringSubscriptions.length > 0 ? (
                        <Badge
                            label={`~${formatCurrency(monthlySubEstimate, { decimals: 0 })}/mo`}
                            tone="accent"
                        />
                    ) : null}
                </View>

                {insights.recurringSubscriptions.length > 0 ? (
                    <View className="mt-2.5">
                        {insights.recurringSubscriptions.map((sub, idx) => (
                            <Pressable
                                key={sub.merchant}
                                onPress={() => {
                                    Haptics.selectionAsync().catch(() => { });
                                    onSelectSubscription(sub);
                                }}
                                className={`flex-row items-center justify-between gap-3 py-3 active:opacity-75 ${idx < insights.recurringSubscriptions.length - 1
                                    ? 'border-b border-border'
                                    : ''
                                    }`}>
                                <View className="flex-1">
                                    <AppText variant="body" weight="600" numberOfLines={1}>
                                        {sub.merchant}
                                    </AppText>
                                    <AppText variant="caption" colorRole="secondary">
                                        {sub.cadenceLabel} · {sub.occurrences} payment
                                        {sub.occurrences > 1 ? 's' : ''} · Last {formatShortDate(sub.lastPaidAt)}
                                    </AppText>
                                </View>
                                <View className="flex-row items-center gap-1.5">
                                    <AppText variant="body" weight="600" tabular>
                                        {formatCurrency(sub.estimatedAmount, { decimals: 0 })}
                                    </AppText>
                                    <ChevronRight size={15} color={mutedColor} />
                                </View>
                            </Pressable>
                        ))}
                    </View>
                ) : (
                    <AppText variant="caption" colorRole="secondary" className="mt-2.5">
                        Detected OTT, SaaS, cloud, and AutoPay mandate subscriptions will appear here automatically.
                    </AppText>
                )}
            </Card>

            {/* Period Category Comparisons */}
            <Card padding="md">
                <View className="flex-row items-center justify-between gap-2">
                    <View className="flex-row items-center gap-2">
                        <CalendarClock size={16} color={primaryColor} />
                        <AppText variant="label" colorRole="secondary">
                            {datePreset === 'all' || datePreset === 'this_month' || datePreset === 'last_month'
                                ? 'MONTHLY CATEGORY COMPARISON'
                                : `CATEGORY COMPARISON (${PRESET_HEADING_LABEL[datePreset]})`}
                        </AppText>
                    </View>
                </View>

                {insights.categoryComparisons.length > 0 ? (
                    <View className="mt-3 gap-3.5">
                        {insights.categoryComparisons.map((c) => {
                            const maxVal = Math.max(c.currentMonth, c.previousMonth, 1);
                            return (
                                <View key={c.categoryId} className="gap-1.5">
                                    <View className="flex-row items-center justify-between">
                                        <AppText variant="body" weight="600">
                                            {c.name}
                                        </AppText>
                                        <View className="flex-row items-center gap-2">
                                            <AppText variant="caption" colorRole="muted" tabular>
                                                Prev {formatCurrency(c.previousMonth, { compact: true })}
                                            </AppText>
                                            <AppText variant="caption" weight="600" tabular>
                                                Now {formatCurrency(c.currentMonth, { compact: true })}
                                            </AppText>
                                            {c.deltaPercent !== null ? (
                                                <Badge
                                                    label={`${c.deltaPercent > 0 ? '+' : ''}${c.deltaPercent}%`}
                                                    tone={c.deltaPercent <= 0 ? 'positive' : 'negative'}
                                                />
                                            ) : null}
                                        </View>
                                    </View>
                                    <View className="h-1.5 overflow-hidden rounded-full bg-elevated">
                                        <View
                                            className="h-1.5 rounded-full"
                                            style={{
                                                width: `${Math.max(4, (c.currentMonth / maxVal) * 100)}%`,
                                                backgroundColor: c.color,
                                            }}
                                        />
                                    </View>
                                </View>
                            );
                        })}
                    </View>
                ) : (
                    <AppText variant="caption" colorRole="secondary" className="mt-2.5">
                        Category trends populate as expenses are logged for the selected period.
                    </AppText>
                )}
            </Card>
        </ScrollView>
    );
});