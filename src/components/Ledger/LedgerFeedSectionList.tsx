import { TransactionDetailItem } from "@/db";
import { formatCurrency } from "@/utils/currency";
import { memo, useCallback } from "react";
import { ActivityIndicator, Platform, Pressable, SectionList, View } from "react-native";

import { TransactionRow } from "../TransactionRow";
import { AppText, Button, Card } from "../ui";

export interface DateSection {
    title: string;
    dayKey: number;
    dailyDebitTotal: number;
    data: TransactionDetailItem[];
}


interface LedgerFeedSectionListProps {
    listKey: string;
    sections: DateSection[];
    totalCount: number;
    isLoading: boolean;
    isLoadingMore: boolean;
    hasMore: boolean;
    activeFilterCount: number;
    hasSearch: boolean;
    mutedColor: string;
    onSelectTransaction: (txn: TransactionDetailItem) => void;
    onLoadMore: () => void;
    onResetFilters: () => void;
}

export const LedgerFeedSectionList = memo(function LedgerFeedSectionList({
    listKey,
    sections,
    totalCount,
    isLoading,
    isLoadingMore,
    hasMore,
    activeFilterCount,
    hasSearch,
    mutedColor,
    onSelectTransaction,
    onLoadMore,
    onResetFilters,
}: LedgerFeedSectionListProps) {
    const keyExtractor = useCallback((item: TransactionDetailItem) => String(item.id), []);

    const renderSectionHeader = useCallback(
        ({ section }: { section: DateSection }) => (
            <View className="mt-3 mb-1.5 flex-row items-center justify-between px-1">
                <AppText variant="label" colorRole="secondary">
                    {section.title.toUpperCase()}
                </AppText>
                {section.dailyDebitTotal > 0 ? (
                    <AppText variant="caption" weight="600" colorRole="muted" tabular>
                        -{formatCurrency(section.dailyDebitTotal, { decimals: 0 })}
                    </AppText>
                ) : null}
            </View>
        ),
        []
    );

    const renderItem = useCallback(
        ({
            item,
            index,
            section,
        }: {
            item: TransactionDetailItem;
            index: number;
            section: DateSection;
        }) => (
            <View
                className={`border-x border-b border-border bg-surface px-3.5 ${index === 0 ? 'rounded-t-2xl border-t' : ''
                    } ${index === section.data.length - 1 ? 'rounded-b-2xl' : ''}`}>
                <TransactionRow
                    item={item}
                    onPress={onSelectTransaction}
                    showDivider={index < section.data.length - 1}
                />
            </View>
        ),
        [onSelectTransaction]
    );

    if (isLoading && sections.length === 0) {
        return (
            <View className="flex-1 items-center justify-center">
                <ActivityIndicator size="small" color={mutedColor} />
            </View>
        );
    }

    return (
        <SectionList
            key={listKey}
            sections={sections}
            keyExtractor={keyExtractor}
            stickySectionHeadersEnabled={false}
            showsVerticalScrollIndicator={false}
            onEndReached={onLoadMore}
            onEndReachedThreshold={0.75}
            initialNumToRender={12}
            maxToRenderPerBatch={10}
            updateCellsBatchingPeriod={40}
            windowSize={7}
            removeClippedSubviews={Platform.OS === 'android'}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 28 }}
            renderSectionHeader={renderSectionHeader}
            renderItem={renderItem}
            ListFooterComponent={
                totalCount > 0 ? (
                    isLoadingMore ? (
                        <View className="flex-row items-center justify-center gap-2 py-4">
                            <ActivityIndicator size="small" color={mutedColor} />
                            <AppText variant="caption" colorRole="muted">
                                Loading more...
                            </AppText>
                        </View>
                    ) : hasMore ? (
                        <Pressable
                            onPress={onLoadMore}
                            className="items-center justify-center py-4 active:opacity-75">
                            <AppText variant="caption" weight="600" colorRole="accent">
                                Load more transactions
                            </AppText>
                        </Pressable>
                    ) : (
                        <View className="items-center justify-center py-4">
                            <AppText variant="caption" colorRole="muted">
                                Showing all {totalCount} transaction{totalCount === 1 ? '' : 's'}
                            </AppText>
                        </View>
                    )
                ) : undefined
            }
            ListEmptyComponent={
                <Card padding="lg" className="mt-3 items-center gap-2">
                    <AppText variant="subtitle">No matching transactions</AppText>
                    <AppText variant="caption" colorRole="secondary" className="text-center">
                        Try clearing active filters or simulating a new SMS/notification.
                    </AppText>
                    {activeFilterCount > 0 || hasSearch ? (
                        <Button
                            label="Reset Filters"
                            size="sm"
                            variant="secondary"
                            onPress={onResetFilters}
                        />
                    ) : null}
                </Card>
            }
        />
    );
});