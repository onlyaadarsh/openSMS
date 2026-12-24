import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import {
  CheckSquare,
  Mail,
  MailOpen,
  Pin,
  PinOff,
  Search,
  Star,
  Trash2,
  X
} from 'lucide-react-native';

import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition
} from 'react';

import {
  Alert,
  AppState,
  FlatList,
  Pressable,
  TextInput,
  View
} from 'react-native';

import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText, Sheet, SyncProgressOverlay } from '@/components';
import { appConfig } from '@/config';
import {
  markAllRead,
  markThreadsUnread,
  prefetchChatThread,
  setMessagesStarred,
  useLiveConversationThreads,
  useLiveFavoriteMessages
} from '@/db';

import {
  type BridgePermissionState,
  buildSimLabelMap,
  deleteThreadsEverywhere,
  drainPendingQueue,
  getNativePermissionState,
  markConversationRead,
  requestPostNotificationPermission,
  resolveContactDisplayName,
  runHistoricalBackfill,
  useContactDirectory,
  useSimCards,
} from '@/services';

import { FilterChipStrip } from '@/components/filter/FilterChipStrip';
import { FavoriteMessageCard } from '@/components/Messages/FabMessage';
import { ThreadFeed } from '@/components/Messages/ThreadFeed';
import { MessageFilterCategory } from '@/shared/constants';
import { useAppStore } from '@/store';
import { useTheme } from '@/theme';
import { startOfDayMs } from '@/utils/date';
import { normalizeThreadAddress } from '@/utils/phone';



export default function MessagesScreen() {
  const { theme } = useTheme();
  const bumpDataVersion = useAppStore((s) => s.bumpDataVersion);
  const bumpMessageVersion = useAppStore((s) => s.bumpMessageVersion);
  const bumpAllReadMessage = useAppStore((s) => s.bumpAllReadMessage);
  const setInitialBackfillDone = useAppStore((s) => s.setInitialBackfillDone);
  const hasPromptedNotificationPermission = useAppStore(
    (s) => s.hasPromptedNotificationPermission
  );
  const setNotificationPermissionPrompted = useAppStore(
    (s) => s.setNotificationPermissionPrompted
  );
  const isBackgroundSyncing = useAppStore((s) => s.isBackgroundSyncing);
  const notificationPromptInFlightRef = useRef(false);
  const pinnedThreads = useAppStore((s) => s.pinnedThreads);
  const togglePinThread = useAppStore((s) => s.togglePinThread);
  const setThreadsPinned = useAppStore((s) => s.setThreadsPinned);
  const unpinThreads = useAppStore((s) => s.unpinThreads);
  const { nameMap, refresh: refreshContacts } = useContactDirectory();

  // Separate immediate chip feedback from concurrent list updates to keep chip taps non-blocking.
  const [selectedFilter, setSelectedFilter] = useState<MessageFilterCategory>(MessageFilterCategory.ALL);
  const [appliedFilter, setAppliedFilter] = useState<MessageFilterCategory>(MessageFilterCategory.ALL);
  const [pageSize, setPageSize] = useState(appConfig.db.threadsPageSize);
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
    if (appliedFilter === MessageFilterCategory.FAV && favCount === 0 && !favLoading) {
      setSelectedFilter(MessageFilterCategory.ALL);
      setAppliedFilter(MessageFilterCategory.ALL);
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
  const { sims, hasPermission: hasSimPermission } = useSimCards();
  const simLabelMap = useMemo(
    () => buildSimLabelMap(sims, hasSimPermission),
    [sims, hasSimPermission]
  );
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
        prev.postNotifications === p.postNotifications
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

  // Ask optional POST_NOTIFICATIONS once after entering the inbox when Default SMS role is active.
  useEffect(() => {
    if (
      !perms?.nativeAvailable ||
      !perms.defaultSmsApp ||
      perms.postNotifications ||
      hasPromptedNotificationPermission ||
      notificationPromptInFlightRef.current
    ) {
      return;
    }

    notificationPromptInFlightRef.current = true;
    const timer = setTimeout(() => {
      setNotificationPermissionPrompted(true);
      requestPostNotificationPermission()
        .then((updated) => {
          setPerms(updated);
        })
        .catch(() => { })
        .finally(() => {
          notificationPromptInFlightRef.current = false;
        });
    }, 450);

    return () => {
      clearTimeout(timer);
      notificationPromptInFlightRef.current = false;
    };
  }, [
    perms?.nativeAvailable,
    perms?.defaultSmsApp,
    perms?.postNotifications,
    hasPromptedNotificationPermission,
    setNotificationPermissionPrompted,
  ]);

  const handleSelectFilter = useCallback(
    (nextFilter: MessageFilterCategory) => {
      Haptics.selectionAsync().catch(() => { });
      setSelectedFilter(nextFilter);
      if (nextFilter === appliedFilter) return;
      startFilterTransition(() => {
        setAppliedFilter(nextFilter);
        setPageSize(appConfig.db.threadsPageSize);
      });
    },
    [appliedFilter, startFilterTransition]
  );

  const handleLoadMore = useCallback(() => {
    if (!hasMore || isLoading || isLoadingMore) return;
    setPageSize((prev) => prev + appConfig.db.threadsPageSize);
  }, [hasMore, isLoading, isLoadingMore]);

  const handlePullRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await drainPendingQueue();
      if (perms?.readSms) {
        await runHistoricalBackfill(
          appConfig.services.recentBackfillDays,
          undefined,
          appConfig.services.recentBackfillLimit
        );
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
      await runHistoricalBackfill(appConfig.services.defaultBackfillDays, (processed, total) => {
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
              setPageSize(appConfig.db.threadsPageSize);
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
                setPageSize(appConfig.db.threadsPageSize);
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
            renderItem={({ item }) => (
              <FavoriteMessageCard
                item={item}
                nameMap={nameMap}
                onOpenThread={handleOpenThread}
                onUnfavMessage={handleUnfavMessage}
              />
            )}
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
            simLabelMap={simLabelMap}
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
              onPress={async () => {
                setActionThread(null);
                Haptics.selectionAsync().catch(() => { });
                const changed = await markAllRead();
                if (changed > 0) {
                  bumpAllReadMessage();
                }
              }}
              className="flex-row items-center gap-3 rounded-2xl border border-border bg-elevated px-4 py-3.5 active:opacity-75">
              <MailOpen size={18} color={theme.colors.primary} />
              <AppText variant="body" weight="600">
                Mark All Read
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