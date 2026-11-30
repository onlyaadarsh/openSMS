import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import {
  Check,
  CheckSquare,
  Mail,
  MailOpen,
  MessageSquare,
  Pin,
  PinOff,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react-native';
import {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
  useTransition,
} from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  TextInput,
  View
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText, Badge, Button, Sheet, SyncProgressOverlay } from '@/components';
import {
  type ConversationThreadItem,
  type FavoriteMessageItem,
  INITIAL_THREAD_PAGE_SIZE,
  markThreadsUnread,
  type MessageFilterCategory,
  prefetchChatThread,
  setMessagesStarred,
  THREAD_PAGE_STEP,
  useLiveConversationThreads,
  useLiveFavoriteMessages,
} from '@/db';

import {
  type BridgePermissionState,
  deleteThreadsEverywhere,
  drainPendingQueue,
  getNativePermissionState,
  markConversationRead,
  resolveContactDisplayName,
  runHistoricalBackfill,
  useContactDirectory,
} from '@/services';

import { useAppStore } from '@/store';
import { useTheme } from '@/theme';
import { formatFullDate, formatShortDate, formatTimeOnly, startOfDayMs } from '@/utils/date';
import { getContactInitials, normalizeThreadAddress } from '@/utils/phone';

const BASE_FILTER_CHIPS: Array<{ id: MessageFilterCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'personal', label: 'Personal' },
  { id: 'finance', label: 'Finance' },
  { id: 'otp', label: 'OTPs' },
  { id: 'promo', label: 'Promotions' },
];

function formatThreadTime(ts: number, todayStart: number): string {
  if (ts >= todayStart) return formatTimeOnly(ts);
  if (ts >= todayStart - 86_400_000) return 'Yesterday';
  return formatShortDate(ts);
}

interface FilterChipStripProps {
  selectedFilter: MessageFilterCategory;
  favCount: number;
  primaryColor: string;
  secondaryColor: string;
  onSelect: (filter: MessageFilterCategory) => void;
}

const FilterChipStrip = memo(function FilterChipStrip({
  selectedFilter,
  favCount,
  primaryColor,
  secondaryColor,
  onSelect,
}: FilterChipStripProps) {
  const chips = useMemo(
    () =>
      favCount > 0 || selectedFilter === 'fav'
        ? [...BASE_FILTER_CHIPS, { id: 'fav' as const, label: `Fav (${favCount})` }]
        : BASE_FILTER_CHIPS,
    [favCount, selectedFilter]
  );

  return (
    <View className="pb-2">
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}>
        {chips.map((chip) => {
          const active = selectedFilter === chip.id;
          return (
            <Pressable
              key={chip.id}
              onPress={() => onSelect(chip.id)}
              className={`flex-row items-center gap-1.5 rounded-full border px-3.5 py-1.5 active:opacity-75 ${active ? 'border-accent bg-accentMuted' : 'border-border bg-surface'
                }`}>
              {chip.id === 'fav' ? (
                <Star
                  size={12}
                  color={active ? primaryColor : secondaryColor}
                  fill={active ? primaryColor : 'transparent'}
                />
              ) : null}
              <AppText
                variant="caption"
                weight="600"
                colorRole={active ? 'accent' : 'secondary'}>
                {chip.label}
              </AppText>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
});

interface ThreadRowItemProps {
  threadAddress: string;
  displayName: string;
  initials: string;
  timeLabel: string;
  preview: string;
  isUnread: boolean;
  isPinned: boolean;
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

const ThreadRowItem = memo(function ThreadRowItem({
  threadAddress,
  displayName,
  initials,
  timeLabel,
  preview,
  isUnread,
  isPinned,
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
          <AppText
            variant="body"
            weight={isUnread ? '700' : '600'}
            numberOfLines={1}
            className="flex-1 text-[15px]">
            {displayName}
          </AppText>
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

const ThreadFeed = memo(function ThreadFeed({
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

      return (
        <ThreadRowItem
          threadAddress={item.threadAddress}
          displayName={displayName}
          initials={initials}
          timeLabel={formatThreadTime(item.latestMessage.receivedAt, todayStart)}
          preview={preview}
          isUnread={isUnread}
          isPinned={isPinned}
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
      extraData={{ selectMode, selectedAddrs, threads }}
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
              ? 'Grant Default SMS or SMS/Notification access to view your real inbox messages and financial insights.'
              : 'Try switching filter chips or clearing your search query.'}
          </AppText>
          {totalMessageCount === 0 ? (
            <View className="mt-5 w-full max-w-[240px]">
              <Button
                label={hasPermission ? 'Sync Past SMS' : 'Grant Permissions'}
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

export default function MessagesScreen() {
  const { theme } = useTheme();
  const bumpDataVersion = useAppStore((s) => s.bumpDataVersion);
  const bumpMessageVersion = useAppStore((s) => s.bumpMessageVersion);
  const setInitialBackfillDone = useAppStore((s) => s.setInitialBackfillDone);
  const isBackgroundSyncing = useAppStore((s) => s.isBackgroundSyncing);
  const pinnedThreads = useAppStore((s) => s.pinnedThreads);
  const togglePinThread = useAppStore((s) => s.togglePinThread);
  const setThreadsPinned = useAppStore((s) => s.setThreadsPinned);
  const unpinThreads = useAppStore((s) => s.unpinThreads);
  const { nameMap, refresh: refreshContacts } = useContactDirectory();

  // Separate immediate chip feedback from concurrent list updates to keep chip taps non-blocking.
  const [selectedFilter, setSelectedFilter] = useState<MessageFilterCategory>('all');
  const [appliedFilter, setAppliedFilter] = useState<MessageFilterCategory>('all');
  const [pageSize, setPageSize] = useState(INITIAL_THREAD_PAGE_SIZE);
  const [isFilterPending, startFilterTransition] = useTransition();

  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);

  const [refreshing, setRefreshing] = useState(false);
  const [perms, setPerms] = useState<BridgePermissionState | null>(null);
  const [syncVisible, setSyncVisible] = useState(false);
  const [syncProgress, setSyncProgress] = useState(0);
  const [syncDone, setSyncDone] = useState(false);

  const [actionThread, setActionThread] = useState<{
    threadAddress: string;
    displayName: string;
    isUnread: boolean;
    isPinned: boolean;
  } | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedAddrs, setSelectedAddrs] = useState<Set<string>>(() => new Set());

  const { messages: favMessages, count: favCount, isLoading: favLoading } =
    useLiveFavoriteMessages();

  useEffect(() => {
    if (appliedFilter === 'fav' && favCount === 0 && !favLoading) {
      setSelectedFilter('all');
      setAppliedFilter('all');
    }
  }, [appliedFilter, favCount, favLoading]);

  const { threads, totalMessageCount, hasMore, isLoading, isLoadingMore } =
    useLiveConversationThreads(
      appliedFilter,
      deferredSearch,
      nameMap,
      pageSize,
      pinnedThreads
    );

  const pinnedSet = useMemo(() => new Set(pinnedThreads), [pinnedThreads]);
  const todayStart = useMemo(() => startOfDayMs(Date.now()), [threads, favMessages]);

  const filteredFavMessages = useMemo(() => {
    if (appliedFilter !== 'fav') return [];
    const q = deferredSearch.trim().toLowerCase();
    if (!q) return favMessages;
    return favMessages.filter((m) => {
      const display = resolveContactDisplayName(m.threadAddress, nameMap).toLowerCase();
      return (
        display.includes(q) ||
        m.sender.toLowerCase().includes(q) ||
        m.body.toLowerCase().includes(q)
      );
    });
  }, [appliedFilter, deferredSearch, favMessages, nameMap]);

  const refreshStatus = useCallback(async () => {
    const p = await getNativePermissionState();
    setPerms((prev) => {
      if (
        prev &&
        prev.nativeAvailable === p.nativeAvailable &&
        prev.defaultSmsApp === p.defaultSmsApp &&
        prev.readSms === p.readSms &&
        prev.receiveSms === p.receiveSms &&
        prev.sendSms === p.sendSms &&
        prev.readContacts === p.readContacts &&
        prev.postNotifications === p.postNotifications &&
        prev.notificationAccess === p.notificationAccess
      ) {
        return prev;
      }
      return p;
    });
  }, []);

  useEffect(() => {
    refreshStatus();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        refreshStatus();
        refreshContacts();
      }
    });
    return () => sub.remove();
  }, [refreshStatus, refreshContacts]);

  const handleSelectFilter = useCallback(
    (nextFilter: MessageFilterCategory) => {
      Haptics.selectionAsync().catch(() => { });
      setSelectedFilter(nextFilter);
      if (nextFilter === appliedFilter) return;
      startFilterTransition(() => {
        setAppliedFilter(nextFilter);
        setPageSize(INITIAL_THREAD_PAGE_SIZE);
      });
    },
    [appliedFilter, startFilterTransition]
  );

  const handleLoadMore = useCallback(() => {
    if (!hasMore || isLoading || isLoadingMore) return;
    setPageSize((prev) => prev + THREAD_PAGE_STEP);
  }, [hasMore, isLoading, isLoadingMore]);

  const handlePullRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await drainPendingQueue();
      if (perms?.readSms) {
        await runHistoricalBackfill(7, undefined, 250);
      }
      bumpDataVersion();
    } finally {
      setTimeout(() => setRefreshing(false), 300);
    }
  }, [perms?.readSms, bumpDataVersion]);

  const handleQuickSync = useCallback(async () => {
    if (!perms?.readSms && !perms?.defaultSmsApp) {
      router.push('/settings/permissions');
      return;
    }
    setSyncProgress(0);
    setSyncDone(false);
    setSyncVisible(true);
    try {
      await runHistoricalBackfill(180, (processed, total) => {
        if (total > 0) setSyncProgress((processed / total) * 100);
      });
      setInitialBackfillDone(Date.now());
      bumpDataVersion();
      setSyncProgress(100);
      setSyncDone(true);
    } catch {
      setSyncVisible(false);
    }
  }, [perms?.readSms, perms?.defaultSmsApp, setInitialBackfillDone, bumpDataVersion]);

  const exitSelectMode = useCallback(() => {
    setSelectMode(false);
    setSelectedAddrs(new Set());
  }, []);

  const toggleSelectThread = useCallback((threadAddress: string) => {
    Haptics.selectionAsync().catch(() => { });
    setSelectedAddrs((prev) => {
      const next = new Set(prev);
      if (next.has(threadAddress)) {
        next.delete(threadAddress);
      } else {
        next.add(threadAddress);
      }
      return next;
    });
  }, []);

  const handleOpenThread = useCallback(
    (threadAddress: string, displayName: string) => {
      if (selectMode) {
        toggleSelectThread(threadAddress);
        return;
      }
      Haptics.selectionAsync().catch(() => { });
      prefetchChatThread(threadAddress);
      router.push({
        pathname: '/chat/[address]',
        params: {
          address: encodeURIComponent(threadAddress),
          name: displayName,
        },
      });
    },
    [selectMode, toggleSelectThread]
  );

  const handleLongPressThread = useCallback(
    (
      threadAddress: string,
      displayName: string,
      isUnread: boolean,
      isPinned: boolean
    ) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => { });
      if (selectMode) {
        toggleSelectThread(threadAddress);
        return;
      }
      setActionThread({ threadAddress, displayName, isUnread, isPinned });
    },
    [selectMode, toggleSelectThread]
  );

  const confirmDeleteThreads = useCallback(
    (addresses: string[], label: string) => {
      if (addresses.length === 0) return;
      Alert.alert(
        addresses.length === 1 ? `Delete ${label}?` : `Delete ${addresses.length} conversations?`,
        'Messages will be removed from openSMS and from your phone SMS inbox when openSMS is your default SMS app.',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Delete',
            style: 'destructive',
            onPress: () => {
              deleteThreadsEverywhere(addresses)
                .then(() => {
                  unpinThreads(addresses);
                  exitSelectMode();
                  bumpDataVersion();
                })
                .catch(() => { });
            },
          },
        ]
      );
    },
    [unpinThreads, exitSelectMode, bumpDataVersion]
  );

  const allSelectedUnread = useMemo(() => {
    if (selectedAddrs.size === 0) return false;
    const unreadMap = new Map<string, number>();
    for (const t of threads) {
      unreadMap.set(t.threadAddress, t.unreadCount);
    }
    for (const addr of selectedAddrs) {
      if ((unreadMap.get(addr) ?? 0) <= 0) return false;
    }
    return true;
  }, [selectedAddrs, threads]);

  const handleBulkReadToggle = useCallback(async () => {
    const targets = Array.from(selectedAddrs);
    if (targets.length === 0) return;
    Haptics.selectionAsync().catch(() => { });
    exitSelectMode();
    try {
      if (allSelectedUnread) {
        await Promise.all(targets.map((addr) => markConversationRead(addr)));
      } else {
        await markThreadsUnread(targets);
      }
    } finally {
      bumpMessageVersion();
    }
  }, [selectedAddrs, allSelectedUnread, exitSelectMode, bumpMessageVersion]);

  const allSelectedPinned = useMemo(() => {
    if (selectedAddrs.size === 0) return false;
    for (const addr of selectedAddrs) {
      const norm = normalizeThreadAddress(addr) || addr;
      if (!pinnedSet.has(norm)) return false;
    }
    return true;
  }, [selectedAddrs, pinnedSet]);

  const handleBulkPinToggle = useCallback(() => {
    const targets = Array.from(selectedAddrs);
    if (targets.length === 0) return;
    Haptics.selectionAsync().catch(() => { });
    setThreadsPinned(targets, !allSelectedPinned);
    exitSelectMode();
  }, [selectedAddrs, allSelectedPinned, setThreadsPinned, exitSelectMode]);

  const handleSelectAllThreads = useCallback(() => {
    Haptics.selectionAsync().catch(() => { });
    if (selectedAddrs.size >= threads.length && threads.length > 0) {
      setSelectedAddrs(new Set());
      return;
    }
    setSelectedAddrs(new Set(threads.map((t) => t.threadAddress)));
  }, [selectedAddrs.size, threads]);

  const handleUnfavMessage = useCallback(
    async (messageId: number) => {
      Haptics.selectionAsync().catch(() => { });
      await setMessagesStarred([messageId], false);
      bumpMessageVersion();
    },
    [bumpMessageVersion]
  );

  const renderFavMessage = useCallback(
    ({ item }: { item: FavoriteMessageItem }) => {
      const displayName = resolveContactDisplayName(item.threadAddress, nameMap);
      const initials = getContactInitials(displayName || item.sender);
      const timeLabel = formatFullDate(item.receivedAt);

      return (
        <Pressable
          onPress={() => handleOpenThread(item.threadAddress, displayName)}
          className="border-b border-border px-4 py-3.5 active:opacity-75">
          <View className="flex-row items-center gap-3">
            <View className="h-10 w-10 items-center justify-center rounded-full border border-border bg-accentMuted">
              <AppText variant="caption" weight="700" colorRole="accent">
                {initials}
              </AppText>
            </View>
            <View className="flex-1">
              <View className="flex-row items-center justify-between gap-2">
                <AppText variant="body" weight="700" numberOfLines={1} className="flex-1">
                  {displayName}
                </AppText>
                <Pressable
                  onPress={() => handleUnfavMessage(item.id)}
                  hitSlop={10}
                  accessibilityLabel="Remove from Fav"
                  className="p-1 active:opacity-70">
                  <Star
                    size={16}
                    color={theme.colors.primary}
                    fill={theme.colors.primary}
                  />
                </Pressable>
              </View>
              <View className="flex-row items-center gap-2">
                <AppText variant="caption" colorRole="muted" tabular>
                  {timeLabel}
                </AppText>
                <Badge label={item.bucket.toUpperCase()} tone="neutral" />
              </View>
            </View>
          </View>
          <AppText variant="body" colorRole="primary" className="mt-2 leading-[20px]">
            {item.body}
          </AppText>
        </Pressable>
      );
    },
    [nameMap, handleOpenThread, handleUnfavMessage, theme.colors.primary]
  );

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-bg">
      {/* Clean Header or Multi-Select Contextual Bar */}
      {selectMode ? (
        <View className="flex-row items-center justify-between px-4 pt-3 pb-2.5">
          <View className="flex-row items-center gap-2.5">
            <Pressable
              onPress={exitSelectMode}
              hitSlop={10}
              className="h-8 w-8 items-center justify-center rounded-full border border-border bg-surface active:opacity-75">
              <X size={16} color={theme.colors.text} />
            </Pressable>
            <AppText variant="subtitle" weight="700" tabular>
              {selectedAddrs.size} selected
            </AppText>
          </View>
          <Pressable
            onPress={handleSelectAllThreads}
            hitSlop={8}
            className="rounded-full border border-border bg-surface px-3 py-1 active:opacity-75">
            <AppText variant="caption" weight="600" colorRole="accent">
              {selectedAddrs.size >= threads.length && threads.length > 0
                ? 'Clear'
                : 'Select all'}
            </AppText>
          </Pressable>
        </View>
      ) : (
        <View className="px-4 pt-3 pb-2.5">
          <AppText variant="title" weight="700">
            Messages
          </AppText>
        </View>
      )}

      {/* Top Search Bar */}
      <View className="px-4 pb-2">
        <View className="h-[42px] flex-row items-center gap-2.5 rounded-xl border border-border bg-surface px-3.5">
          <Search size={16} color={theme.colors.textMuted} />
          <TextInput
            value={search}
            onChangeText={(nextText) => {
              setSearch(nextText);
              setPageSize(INITIAL_THREAD_PAGE_SIZE);
            }}
            placeholder={
              appliedFilter === 'fav'
                ? 'Search favorite messages...'
                : 'Search messages, contacts, numbers...'
            }
            placeholderTextColor={theme.colors.textMuted}
            className="flex-1 text-[14px] text-fg"
          />
          {search ? (
            <Pressable
              onPress={() => {
                setSearch('');
                setPageSize(INITIAL_THREAD_PAGE_SIZE);
              }}
              hitSlop={8}>
              <X size={15} color={theme.colors.textMuted} />
            </Pressable>
          ) : null}
        </View>
      </View>

      {/* Category Filter Chips (shows Fav tab automatically when user stars >= 1 SMS) */}
      <FilterChipStrip
        selectedFilter={selectedFilter}
        favCount={favCount}
        primaryColor={theme.colors.primary}
        secondaryColor={theme.colors.textSecondary}
        onSelect={handleSelectFilter}
      />

      {/* Conversation List / Favorite Messages View */}
      <View className={`flex-1 ${isFilterPending || isLoading ? 'opacity-80' : ''}`}>
        {appliedFilter === 'fav' ? (
          <FlatList
            data={filteredFavMessages}
            keyExtractor={(item) => String(item.id)}
            renderItem={renderFavMessage}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              flexGrow: filteredFavMessages.length === 0 ? 1 : undefined,
              paddingBottom: 24,
            }}
            ListEmptyComponent={
              <View className="flex-1 items-center justify-center px-8 py-16">
                <View className="h-14 w-14 items-center justify-center rounded-2xl border border-border bg-surface">
                  <Star size={24} color={theme.colors.textMuted} strokeWidth={1.7} />
                </View>
                <AppText variant="subtitle" className="mt-4 text-center">
                  No favorite messages
                </AppText>
                <AppText
                  variant="body"
                  colorRole="secondary"
                  className="mt-1.5 text-center leading-[20px]">
                  Press and hold messages inside any chat to add them to Favorites.
                </AppText>
              </View>
            }
          />
        ) : (
          <ThreadFeed
            appliedFilter={appliedFilter}
            threads={threads}
            nameMap={nameMap}
            todayStart={todayStart}
            totalMessageCount={totalMessageCount}
            isLoading={isLoading}
            isLoadingMore={isLoadingMore}
            isBackgroundSyncing={isBackgroundSyncing}
            hasMore={hasMore}
            refreshing={refreshing}
            primaryColor={theme.colors.primary}
            onPrimaryColor={theme.colors.onPrimary}
            mutedColor={theme.colors.textMuted}
            hasPermission={Boolean(perms?.readSms || perms?.defaultSmsApp)}
            pinnedSet={pinnedSet}
            selectMode={selectMode}
            selectedAddrs={selectedAddrs}
            onRefresh={handlePullRefresh}
            onLoadMore={handleLoadMore}
            onQuickSync={handleQuickSync}
            onOpenThread={handleOpenThread}
            onLongPressThread={handleLongPressThread}
          />
        )}
      </View>

      {/* Multi-Select Bottom Action Bar */}
      {selectMode ? (
        <View className="flex-row items-center justify-around border-t border-border bg-surface px-3 py-2.5">
          <Pressable
            onPress={handleBulkReadToggle}
            disabled={selectedAddrs.size === 0}
            className="items-center gap-1 px-4 py-1.5 active:opacity-75 disabled:opacity-40">
            {allSelectedUnread ? (
              <MailOpen size={18} color={theme.colors.text} />
            ) : (
              <Mail size={18} color={theme.colors.text} />
            )}
            <AppText variant="caption" weight="600">
              {allSelectedUnread ? 'Read' : 'Unread'}
            </AppText>
          </Pressable>

          <Pressable
            onPress={handleBulkPinToggle}
            disabled={selectedAddrs.size === 0}
            className="items-center gap-1 px-4 py-1.5 active:opacity-75 disabled:opacity-40">
            {allSelectedPinned ? (
              <PinOff size={18} color={theme.colors.text} />
            ) : (
              <Pin size={18} color={theme.colors.text} />
            )}
            <AppText variant="caption" weight="600">
              {allSelectedPinned ? 'Unpin' : 'Pin'}
            </AppText>
          </Pressable>

          <Pressable
            onPress={() => confirmDeleteThreads(Array.from(selectedAddrs), 'conversations')}
            disabled={selectedAddrs.size === 0}
            className="items-center gap-1 px-4 py-1.5 active:opacity-75 disabled:opacity-40">
            <Trash2 size={18} color={theme.colors.negative} />
            <AppText variant="caption" weight="600" colorRole="negative">
              Delete
            </AppText>
          </Pressable>
        </View>
      ) : null}

      {/* Conversation Long-Press Action Drawer */}
      <Sheet
        visible={Boolean(actionThread)}
        onClose={() => setActionThread(null)}
        title={actionThread?.displayName || 'Conversation'}
        subtitle={actionThread?.threadAddress}
        scrollable={false}>
        {actionThread ? (
          <View className="gap-2 pb-2">
            <Pressable
              onPress={async () => {
                const target = actionThread;
                setActionThread(null);
                Haptics.selectionAsync().catch(() => { });
                if (target.isUnread) {
                  await markConversationRead(target.threadAddress);
                } else {
                  await markThreadsUnread([target.threadAddress]);
                }
                bumpMessageVersion();
              }}
              className="flex-row items-center gap-3 rounded-2xl border border-border bg-elevated px-4 py-3.5 active:opacity-75">
              <Mail size={18} color={theme.colors.primary} />
              <AppText variant="body" weight="600">
                {actionThread.isUnread ? 'Mark as read' : 'Mark as unread'}
              </AppText>
            </Pressable>

            <Pressable
              onPress={() => {
                const target = actionThread;
                setActionThread(null);
                Haptics.selectionAsync().catch(() => { });
                togglePinThread(target.threadAddress);
              }}
              className="flex-row items-center gap-3 rounded-2xl border border-border bg-elevated px-4 py-3.5 active:opacity-75">
              {actionThread.isPinned ? (
                <PinOff size={18} color={theme.colors.primary} />
              ) : (
                <Pin size={18} color={theme.colors.primary} />
              )}
              <AppText variant="body" weight="600">
                {actionThread.isPinned ? 'Unpin conversation' : 'Pin to top'}
              </AppText>
            </Pressable>

            <Pressable
              onPress={() => {
                const target = actionThread;
                setActionThread(null);
                Haptics.selectionAsync().catch(() => { });
                setSelectMode(true);
                setSelectedAddrs(new Set([target.threadAddress]));
              }}
              className="flex-row items-center gap-3 rounded-2xl border border-border bg-elevated px-4 py-3.5 active:opacity-75">
              <CheckSquare size={18} color={theme.colors.primary} />
              <AppText variant="body" weight="600">
                Select
              </AppText>
            </Pressable>

            <Pressable
              onPress={() => {
                const target = actionThread;
                setActionThread(null);
                confirmDeleteThreads([target.threadAddress], target.displayName);
              }}
              className="flex-row items-center gap-3 rounded-2xl border border-negative/40 bg-negativeMuted px-4 py-3.5 active:opacity-75">
              <Trash2 size={18} color={theme.colors.negative} />
              <AppText variant="body" weight="600" colorRole="negative">
                Delete
              </AppText>
            </Pressable>
          </View>
        ) : null}
      </Sheet>

      <SyncProgressOverlay
        visible={syncVisible}
        progress={syncProgress}
        title="Syncing messages..."
        subtitle="Reading standard Android SMS & MMS inbox on-device."
        done={syncDone}
        onContinue={() => setSyncVisible(false)}
      />
    </SafeAreaView>
  );
}
