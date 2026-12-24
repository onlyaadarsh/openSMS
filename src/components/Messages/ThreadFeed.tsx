import { ConversationThreadItem } from "@/db";
import { resolveContactDisplayName } from "@/services";
import { BASE_FILTER_CHIPS, MessageFilterCategory } from "@/shared/constants";
import { formatThreadTime } from "@/utils/date";
import { getContactInitials, normalizeThreadAddress } from "@/utils/phone";
import { Check, MessageSquare, Pin } from "lucide-react-native";
import { memo, useCallback } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, View } from "react-native";
import { AppText, Button } from "../ui";

interface ThreadFeedProps {
    appliedFilter: MessageFilterCategory;
    threads: ConversationThreadItem[];
    nameMap: Record<string, string>;
    todayStart: number;
    totalMessageCount: number;
    isLoading: boolean;
    isLoadingMore: boolean;
    isBackgroundSyncing: boolean;
    hasMore: boolean;
    refreshing: boolean;
    primaryColor: string;
    onPrimaryColor: string;
    mutedColor: string;
    hasPermission: boolean;
    pinnedSet: Set<string>;
    simLabelMap?: Record<number, string>;
    selectMode: boolean;
    selectedAddrs: Set<string>;
    onRefresh: () => void;
    onLoadMore: () => void;
    onQuickSync: () => void;
    onOpenThread: (threadAddress: string, displayName: string) => void;
    onLongPressThread: (
        threadAddress: string,
        displayName: string,
        isUnread: boolean,
        isPinned: boolean
    ) => void;
}


// Thred Item Feed.

interface ThreadRowItemProps {
    threadAddress: string;
    displayName: string;
    initials: string;
    timeLabel: string;
    preview: string;
    isUnread: boolean;
    isPinned: boolean;
    simLabel?: string | null;
    selectMode: boolean;
    isSelected: boolean;
    primaryColor: string;
    onPrimaryColor: string;
    onPress: (threadAddress: string, displayName: string) => void;
    onLongPress: (
        threadAddress: string,
        displayName: string,
        isUnread: boolean,
        isPinned: boolean
    ) => void;
}



export const ThreadFeed = memo(function ThreadFeed({
    appliedFilter,
    threads,
    nameMap,
    todayStart,
    totalMessageCount,
    isLoading,
    isLoadingMore,
    isBackgroundSyncing,
    hasMore,
    refreshing,
    primaryColor,
    onPrimaryColor,
    mutedColor,
    hasPermission,
    pinnedSet,
    simLabelMap,
    selectMode,
    selectedAddrs,
    onRefresh,
    onLoadMore,
    onQuickSync,
    onOpenThread,
    onLongPressThread,
}: ThreadFeedProps) {
    const keyExtractor = useCallback(
        (item: ConversationThreadItem) => `${item.threadAddress}:${item.unreadCount > 0 ? 1 : 0}`,
        []
    );

    const renderThread = useCallback(
        ({ item }: { item: ConversationThreadItem }) => {
            const displayName = resolveContactDisplayName(item.threadAddress, nameMap);
            const initials = getContactInitials(displayName || item.displayAddress);
            const isUnread = item.unreadCount > 0;
            const normAddr = normalizeThreadAddress(item.threadAddress) || item.threadAddress;
            const isPinned = pinnedSet.has(normAddr);
            const isSelected = selectMode && selectedAddrs.has(item.threadAddress);
            const isOutbound = item.latestMessage.direction === 'outbound';
            const hasMedia = Boolean(item.latestMessage.mediaUri);
            const rawPreview = hasMedia
                ? item.latestMessage.body === 'Photo attachment'
                    ? 'Photo'
                    : `Photo · ${item.latestMessage.body}`
                : item.latestMessage.body;
            const preview = isOutbound ? `You: ${rawPreview}` : rawPreview;
            const simLabel =
                item.latestMessage.subscriptionId != null
                    ? simLabelMap?.[item.latestMessage.subscriptionId] ?? null
                    : null;

            return (
                <ThreadRowItem
                    threadAddress={item.threadAddress}
                    displayName={displayName}
                    initials={initials}
                    timeLabel={formatThreadTime(item.latestMessage.receivedAt, todayStart)}
                    preview={preview}
                    isUnread={isUnread}
                    isPinned={isPinned}
                    simLabel={simLabel}
                    selectMode={selectMode}
                    isSelected={isSelected}
                    primaryColor={primaryColor}
                    onPrimaryColor={onPrimaryColor}
                    onPress={onOpenThread}
                    onLongPress={onLongPressThread}
                />
            );
        },
        [
            nameMap,
            todayStart,
            pinnedSet,
            simLabelMap,
            selectMode,
            selectedAddrs,
            primaryColor,
            onPrimaryColor,
            onOpenThread,
            onLongPressThread,
        ]
    );

    if ((isLoading || (isBackgroundSyncing && totalMessageCount === 0)) && threads.length === 0) {
        return (
            <View className="flex-1 items-center justify-center px-6">
                <ActivityIndicator size="small" color={primaryColor} />
                {isBackgroundSyncing ? (
                    <AppText variant="caption" colorRole="secondary" className="mt-2.5 text-center">
                        Syncing recent messages in the background...
                    </AppText>
                ) : null}
            </View>
        );
    }

    const filterLabel =
        appliedFilter === 'otp'
            ? 'OTP'
            : BASE_FILTER_CHIPS.find((c) => c.id === appliedFilter)?.label ?? 'All';

    return (
        <FlatList
            key={appliedFilter}
            data={threads}
            extraData={{ selectMode, selectedAddrs, threads, simLabelMap }}
            keyExtractor={keyExtractor}
            renderItem={renderThread}
            onEndReached={onLoadMore}
            onEndReachedThreshold={0.8}
            initialNumToRender={12}
            maxToRenderPerBatch={10}
            updateCellsBatchingPeriod={40}
            windowSize={7}
            removeClippedSubviews={false}
            keyboardShouldPersistTaps="handled"
            refreshControl={
                <RefreshControl
                    refreshing={refreshing}
                    onRefresh={onRefresh}
                    tintColor={primaryColor}
                />
            }
            ListFooterComponent={
                threads.length > 0 ? (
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
                                Load more conversations
                            </AppText>
                        </Pressable>
                    ) : (
                        <View className="items-center justify-center py-4">
                            <AppText variant="caption" colorRole="muted">
                                Showing all {threads.length}{' '}
                                {appliedFilter === 'all' ? '' : `${filterLabel} `}
                                conversation{threads.length === 1 ? '' : 's'}
                            </AppText>
                        </View>
                    )
                ) : undefined
            }
            contentContainerStyle={{
                flexGrow: threads.length === 0 ? 1 : undefined,
                paddingBottom: 24,
            }}
            ListEmptyComponent={
                <View className="flex-1 items-center justify-center px-8 py-16">
                    <View className="h-14 w-14 items-center justify-center rounded-2xl border border-border bg-surface">
                        <MessageSquare size={24} color={mutedColor} strokeWidth={1.7} />
                    </View>
                    <AppText variant="subtitle" className="mt-4 text-center">
                        {totalMessageCount === 0
                            ? 'No messages synced yet'
                            : 'No conversations match your filter'}
                    </AppText>
                    <AppText
                        variant="body"
                        colorRole="secondary"
                        className="mt-1.5 text-center leading-[20px]">
                        {totalMessageCount === 0
                            ? 'Set openSMS as your Default SMS app to view your real inbox messages and financial insights.'
                            : 'Try switching filter chips or clearing your search query.'}
                    </AppText>
                    {totalMessageCount === 0 ? (
                        <View className="mt-5 w-full max-w-[240px]">
                            <Button
                                label={hasPermission ? 'Sync Past SMS' : 'Set as Default SMS'}
                                onPress={onQuickSync}
                                fullWidth
                            />
                        </View>
                    ) : null}
                </View>
            }
        />
    );
});





const ThreadRowItem = memo(function ThreadRowItem({
    threadAddress,
    displayName,
    initials,
    timeLabel,
    preview,
    isUnread,
    isPinned,
    simLabel,
    selectMode,
    isSelected,
    primaryColor,
    onPrimaryColor,
    onPress,
    onLongPress,
}: ThreadRowItemProps) {
    return (
        <Pressable
            onPress={() => onPress(threadAddress, displayName)}
            onLongPress={() => onLongPress(threadAddress, displayName, isUnread, isPinned)}
            delayLongPress={260}
            className={`flex-row items-center gap-3.5 border-b border-border px-4 py-3.5 active:opacity-75 ${isSelected ? 'bg-accentMuted/40' : ''
                }`}>
            {selectMode ? (
                <View
                    className={`h-6 w-6 items-center justify-center rounded-full border ${isSelected ? 'border-accent bg-accent' : 'border-borderStrong bg-surface'
                        }`}>
                    {isSelected ? <Check size={14} color={onPrimaryColor} strokeWidth={2.5} /> : null}
                </View>
            ) : null}

            <View
                className={`h-11 w-11 items-center justify-center rounded-full border ${isUnread ? 'border-accent bg-accentMuted' : 'border-border bg-elevated'
                    }`}>
                <AppText
                    variant="body"
                    weight="700"
                    colorRole={isUnread ? 'accent' : 'secondary'}>
                    {initials}
                </AppText>
            </View>

            <View className="flex-1">
                <View className="flex-row items-center justify-between gap-2">
                    <View className="flex-1 flex-row items-center gap-1.5">
                        <AppText
                            variant="body"
                            weight={isUnread ? '700' : '600'}
                            numberOfLines={1}
                            className="shrink text-[12px]">
                            {displayName}
                        </AppText>
                        {simLabel ? (
                            <View className="rounded-md border border-border bg-elevated px-1 py-0.3">
                                <AppText
                                    variant="caption"
                                    colorRole="secondary"
                                    className="font-semibold tracking-[0.2px]"
                                    style={{ fontSize: 9, lineHeight: 10 }}>
                                    {simLabel}
                                </AppText>
                            </View>
                        ) : null}
                    </View>
                    <View className="flex-row items-center gap-1.5">
                        {isPinned ? <Pin size={12} color={primaryColor} /> : null}
                        <AppText
                            variant="caption"
                            colorRole={isUnread ? 'accent' : 'muted'}
                            weight={isUnread ? '600' : '400'}
                            tabular>
                            {timeLabel}
                        </AppText>
                    </View>
                </View>

                <View className="mt-0.5 flex-row items-center justify-between gap-3">
                    <AppText
                        variant="caption"
                        colorRole={isUnread ? 'primary' : 'secondary'}
                        weight={isUnread ? '500' : '400'}
                        numberOfLines={1}
                        className="flex-1 text-[13px]">
                        {preview}
                    </AppText>
                    {isUnread ? <View className="h-2.5 w-2.5 rounded-full bg-accent" /> : null}
                </View>
            </View>
        </Pressable>
    );
});