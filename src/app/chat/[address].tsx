import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import {
  ArrowLeft,
  Check,
  CheckSquare,
  Copy,
  Forward,
  Info,
  Star,
  Trash2,
  X,
} from 'lucide-react-native';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  AppText,
  type ContactAttachment,
  type MediaAttachment,
  MessageComposer,
  Sheet,
} from '@/components';
import {
  CHAT_PAGE_STEP,
  type ChatThreadMessageItem,
  getRawMessageDetails,
  INITIAL_CHAT_PAGE_SIZE,
  type RawMessageRow,
  setMessagesStarred,
  useLiveChatThread,
} from '@/db';
import {
  deleteMessagesEverywhere,
  launchSystemMmsFallback,
  markConversationRead,
  resolveContactDisplayName,
  sendConversationMessage,
  useContactDirectory,
} from '@/services';
import { useAppStore } from '@/store';
import { useTheme } from '@/theme';
import { formatFullDate } from '@/utils/date';
import { useAndroidKeyboardHeight } from '@/utils/keyboard';
import { navigateBackSafe } from '@/utils/navigation';

const TIME_META_TEXT_STYLE = { fontSize: 10 } as const;
const THREAD_FOOTER_TEXT_STYLE = { fontSize: 11 } as const;
const MAX_MESSAGES = 400;

interface ChatMessageBubbleProps {
  item: ChatThreadMessageItem;
  isCopied: boolean;
  selectMode: boolean;
  isSelected: boolean;
  showDeliveryStatus: boolean;
  primaryColor: string;
  positiveColor: string;
  onPrimaryColor: string;
  onCopyOtp: (id: number, code: string) => void;
  onToggleSelect: (id: number) => void;
  onLongPressMessage: (item: ChatThreadMessageItem) => void;
}

const ChatMessageBubble = memo(function ChatMessageBubble({
  item,
  isCopied,
  selectMode,
  isSelected,
  showDeliveryStatus,
  primaryColor,
  positiveColor,
  onPrimaryColor,
  onCopyOtp,
  onToggleSelect,
  onLongPressMessage,
}: ChatMessageBubbleProps) {
  const isOutbound = item.direction === 'outbound';
  const isFailed = item.deliveryStatus === 'failed';
  const isSending = item.deliveryStatus === 'sending';
  const isDelivered = item.deliveryStatus === 'delivered';

  return (
    <Pressable
      onPress={selectMode ? () => onToggleSelect(item.id) : undefined}
      onLongPress={() => onLongPressMessage(item)}
      delayLongPress={250}
      className={`mb-2.5 flex-row items-center px-4 ${
        isSelected ? 'bg-accentMuted/35 py-1' : ''
      }`}>
      {selectMode ? (
        <View
          className={`mr-2.5 h-5 w-5 items-center justify-center rounded-full border ${
            isSelected ? 'border-accent bg-accent' : 'border-borderStrong bg-surface'
          }`}>
          {isSelected ? <Check size={12} color={onPrimaryColor} strokeWidth={2.5} /> : null}
        </View>
      ) : null}

      <View className={`flex-1 ${isOutbound ? 'items-end' : 'items-start'}`}>
        <View
          className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 ${
            isOutbound
              ? isFailed
                ? 'border border-negative bg-negativeMuted'
                : 'bg-accent'
              : 'border border-border bg-surface'
          }`}>
          {item.mediaUri ? (
            <Image
              source={{ uri: item.mediaUri }}
              resizeMode="cover"
              className="mb-2 h-44 w-56 rounded-xl bg-elevated"
            />
          ) : null}

          {item.body ? (
            <AppText
              variant="body"
              colorRole={
                isOutbound ? (isFailed ? 'negative' : 'onPrimary') : 'primary'
              }
              className="leading-[20px]">
              {item.body}
            </AppText>
          ) : null}

          {!isOutbound && item.otpCode ? (
            <Pressable
              onPress={() => (selectMode ? onToggleSelect(item.id) : onCopyOtp(item.id, item.otpCode!))}
              className="mt-2 flex-row items-center gap-1.5 self-start rounded-xl border border-border bg-elevated px-2.5 py-1.5 active:opacity-75">
              {isCopied ? (
                <Check size={13} color={positiveColor} />
              ) : (
                <Copy size={13} color={primaryColor} />
              )}
              <AppText variant="caption" weight="600" colorRole="accent" tabular>
                {isCopied ? `Copied ${item.otpCode}` : `Copy OTP ${item.otpCode}`}
              </AppText>
            </Pressable>
          ) : null}
        </View>

        <View className="mt-1 flex-row items-center gap-1.5 px-1">
          {item.isStarred ? (
            <Star size={10} color={primaryColor} fill={primaryColor} />
          ) : null}
          <AppText variant="caption" colorRole="muted" style={TIME_META_TEXT_STYLE}>
            {item.timeLabel}
          </AppText>
          {isOutbound && (isSending || isFailed || showDeliveryStatus) ? (
            <AppText
              variant="caption"
              colorRole={isFailed ? 'negative' : isDelivered ? 'positive' : 'muted'}
              style={TIME_META_TEXT_STYLE}>
              · {isSending ? 'Sending...' : isFailed ? 'Failed' : isDelivered ? 'Delivered' : 'Sent'}
            </AppText>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
});

export default function ChatThreadScreen() {
  const { theme } = useTheme();
  const bumpMessageVersion = useAppStore((s) => s.bumpMessageVersion);
  const bumpDataVersion = useAppStore((s) => s.bumpDataVersion);
  const preferredSimSubscriptionId = useAppStore((s) => s.preferredSimSubscriptionId);
  const showDeliveryStatus = useAppStore((s) => s.notificationPrefs?.deliveryStatus ?? true);
  const androidKeyboardHeight = useAndroidKeyboardHeight();
  const params = useLocalSearchParams<{
    address?: string;
    name?: string;
    body?: string;
  }>();

  const decodedAddress = useMemo(() => {
    const raw = params.address ?? '';
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }, [params.address]);

  const contactDirectory = useContactDirectory();
  const { nameMap } = contactDirectory;

  const [pageSize, setPageSize] = useState(INITIAL_CHAT_PAGE_SIZE);
  useEffect(() => {
    setPageSize(INITIAL_CHAT_PAGE_SIZE);
  }, [decodedAddress]);
  const { messages, hasMore, hasUnread, isLoading, isLoadingMore } = useLiveChatThread(
    decodedAddress,
    pageSize
  );

  const [text, setText] = useState(params.body ?? '');
  const [attachedMedia, setAttachedMedia] = useState<MediaAttachment | null>(null);
  const [attachedContact, setAttachedContact] = useState<ContactAttachment | null>(null);
  const [sending, setSending] = useState(false);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [toastNote, setToastNote] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<ChatThreadMessageItem | null>(null);
  const [detailsRow, setDetailsRow] = useState<RawMessageRow | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(() => new Set());
  const markingReadRef = useRef(false);

  const showToast = useCallback((note: string) => {
    setToastNote(note);
    setTimeout(() => {
      setToastNote((cur) => (cur === note ? null : cur));
    }, 2200);
  }, []);

  const displayName = useMemo(() => {
    const resolved = resolveContactDisplayName(decodedAddress, nameMap);
    if (resolved !== decodedAddress) return resolved;
    return params.name?.trim() || decodedAddress;
  }, [decodedAddress, nameMap, params.name]);

  const showSubtitle = displayName !== decodedAddress && decodedAddress.length > 0;

  useEffect(() => {
    if (!decodedAddress || !hasUnread || markingReadRef.current) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      if (cancelled || markingReadRef.current) return;
      markingReadRef.current = true;
      markConversationRead(decodedAddress)
        .then((changed) => {
          if (!cancelled && changed) {
            bumpMessageVersion();
          }
        })
        .catch(() => {})
        .finally(() => {
          markingReadRef.current = false;
        });
    }, 320);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [decodedAddress, hasUnread, bumpMessageVersion]);

  const handleCopyOtp = useCallback(async (id: number, code: string) => {
    await Clipboard.setStringAsync(code);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setCopiedId(id);
    setTimeout(() => {
      setCopiedId((cur) => (cur === id ? null : cur));
    }, 2200);
  }, []);

  const handleSend = async () => {
    if (sending) return;
    let combinedBody = text.trim();
    if (attachedContact) {
      const cardLine = `${attachedContact.name}: ${attachedContact.phoneNumber}`;
      combinedBody = combinedBody ? `${combinedBody}\n${cardLine}` : cardLine;
    }
    const mediaSnapshot = attachedMedia;

    setSending(true);
    try {
      const outcome = await sendConversationMessage({
        addresses: [decodedAddress],
        body: combinedBody,
        mediaUri: mediaSnapshot?.uri ?? null,
        mediaMimeType: mediaSnapshot?.mimeType ?? null,
        subscriptionId: preferredSimSubscriptionId,
      });

      bumpMessageVersion();

      if (outcome.ok) {
        setText('');
        setAttachedMedia(null);
        setAttachedContact(null);
      } else if (outcome.carrierFallbackAvailable) {
        Alert.alert(
          'Carrier MMS Unavailable',
          outcome.errorMessage ||
            'Carrier MMSC could not send this attachment directly. Open system MMS / Share instead?',
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Open System MMS',
              onPress: () => {
                launchSystemMmsFallback(
                  [decodedAddress],
                  combinedBody,
                  mediaSnapshot?.uri ?? null
                ).catch(() => {});
              },
            },
          ]
        );
      } else {
        Alert.alert('Message Not Sent', outcome.errorMessage || 'Unable to send message.');
      }
    } finally {
      setSending(false);
    }
  };

  const exitSelectMode = useCallback(() => {
    setSelectMode(false);
    setSelectedIds(new Set());
  }, []);

  const toggleSelectMessage = useCallback((id: number) => {
    Haptics.selectionAsync().catch(() => {});
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const handleLongPressMessage = useCallback(
    (item: ChatThreadMessageItem) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      if (selectMode) {
        toggleSelectMessage(item.id);
        return;
      }
      setActionMessage(item);
    },
    [selectMode, toggleSelectMessage]
  );

  const handleCopyText = useCallback(
    async (value: string) => {
      const trimmed = value.trim();
      if (!trimmed) return;
      await Clipboard.setStringAsync(trimmed);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      showToast('Copied to clipboard');
    },
    [showToast]
  );

  const handleForwardText = useCallback((body: string) => {
    Haptics.selectionAsync().catch(() => {});
    router.push({
      pathname: '/compose',
      params: { body },
    });
  }, []);

  const handleViewDetails = useCallback(async (item: ChatThreadMessageItem) => {
    Haptics.selectionAsync().catch(() => {});
    const full = await getRawMessageDetails(item.id);
    if (full) {
      setDetailsRow(full);
    }
  }, []);

  const confirmDeleteMessages = useCallback(
    (ids: number[]) => {
      if (ids.length === 0) return;
      Alert.alert(
        ids.length === 1 ? 'Delete message?' : `Delete ${ids.length} messages?`,
        'Deletes from openSMS and from your phone SMS inbox when openSMS is your default SMS app.',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Delete',
            style: 'destructive',
            onPress: () => {
              deleteMessagesEverywhere(ids)
                .then((outcome) => {
                  exitSelectMode();
                  bumpDataVersion();
                  showToast(
                    outcome.isDefaultSmsApp
                      ? 'Deleted from openSMS & phone SMS'
                      : 'Deleted from openSMS'
                  );
                })
                .catch(() => {});
            },
          },
        ]
      );
    },
    [exitSelectMode, bumpDataVersion, showToast]
  );

  const selectedItems = useMemo(() => {
    if (!selectMode || selectedIds.size === 0) return [];
    return messages
      .filter((m) => selectedIds.has(m.id))
      .sort((a, b) => a.receivedAt - b.receivedAt);
  }, [selectMode, selectedIds, messages]);

  const allSelectedStarred = useMemo(
    () => selectedItems.length > 0 && selectedItems.every((m) => m.isStarred),
    [selectedItems]
  );

  const handleBulkToggleFav = useCallback(async () => {
    if (selectedItems.length === 0) return;
    Haptics.selectionAsync().catch(() => {});
    const nextStar = !allSelectedStarred;
    await setMessagesStarred(
      selectedItems.map((m) => m.id),
      nextStar
    );
    exitSelectMode();
    bumpMessageVersion();
    showToast(nextStar ? 'Added to Fav' : 'Removed from Fav');
  }, [selectedItems, allSelectedStarred, exitSelectMode, bumpMessageVersion, showToast]);

  const handleBulkCopy = useCallback(async () => {
    if (selectedItems.length === 0) return;
    const joined = selectedItems.map((m) => m.body).filter(Boolean).join('\n\n');
    await handleCopyText(joined);
    exitSelectMode();
  }, [selectedItems, handleCopyText, exitSelectMode]);

  const handleBulkForward = useCallback(() => {
    if (selectedItems.length === 0) return;
    const joined = selectedItems.map((m) => m.body).filter(Boolean).join('\n\n');
    exitSelectMode();
    handleForwardText(joined);
  }, [selectedItems, exitSelectMode, handleForwardText]);

  const handleSelectAll = useCallback(() => {
    Haptics.selectionAsync().catch(() => {});
    if (selectedIds.size >= messages.length && messages.length > 0) {
      setSelectedIds(new Set());
      return;
    }
    setSelectedIds(new Set(messages.map((m) => m.id)));
  }, [selectedIds.size, messages]);

  const keyExtractor = useCallback((item: ChatThreadMessageItem) => String(item.id), []);

  const handleLoadOlder = useCallback(() => {
    if (!hasMore || isLoading || isLoadingMore || pageSize >= MAX_MESSAGES) return;
    setPageSize((prev) => Math.min(prev + CHAT_PAGE_STEP, MAX_MESSAGES));
  }, [hasMore, isLoading, isLoadingMore, pageSize]);

  const startedLabel = useMemo(() => {
    if (hasMore || messages.length === 0) return null;
    return `Started ${formatFullDate(messages[messages.length - 1].receivedAt)}`;
  }, [hasMore, messages]);

  const renderBubble = useCallback(
    ({ item }: { item: ChatThreadMessageItem }) => (
      <ChatMessageBubble
        item={item}
        isCopied={copiedId === item.id}
        selectMode={selectMode}
        isSelected={selectMode && selectedIds.has(item.id)}
        showDeliveryStatus={showDeliveryStatus}
        primaryColor={theme.colors.primary}
        positiveColor={theme.colors.positive}
        onPrimaryColor={theme.colors.onPrimary}
        onCopyOtp={handleCopyOtp}
        onToggleSelect={toggleSelectMessage}
        onLongPressMessage={handleLongPressMessage}
      />
    ),
    [
      copiedId,
      selectMode,
      selectedIds,
      showDeliveryStatus,
      theme.colors.primary,
      theme.colors.positive,
      theme.colors.onPrimary,
      handleCopyOtp,
      toggleSelectMessage,
      handleLongPressMessage,
    ]
  );

  return (
    <SafeAreaView className="flex-1 bg-bg">
      {/* Clean Thread Header or Multi-Select Bar */}
      {selectMode ? (
        <View className="flex-row items-center justify-between border-b border-border px-4 py-2.5">
          <View className="flex-row items-center gap-3">
            <Pressable
              onPress={exitSelectMode}
              hitSlop={10}
              className="h-9 w-9 items-center justify-center rounded-full border border-border bg-surface active:opacity-75">
              <X size={18} color={theme.colors.text} />
            </Pressable>
            <AppText variant="subtitle" weight="700" tabular>
              {selectedIds.size} selected
            </AppText>
          </View>
          <Pressable
            onPress={handleSelectAll}
            hitSlop={8}
            className="rounded-full border border-border bg-surface px-3 py-1 active:opacity-75">
            <AppText variant="caption" weight="600" colorRole="accent">
              {selectedIds.size >= messages.length && messages.length > 0
                ? 'Clear'
                : 'Select all'}
            </AppText>
          </Pressable>
        </View>
      ) : (
        <View className="flex-row items-center gap-3 border-b border-border px-4 py-2.5">
          <Pressable
            onPress={navigateBackSafe}
            hitSlop={10}
            className="h-9 w-9 items-center justify-center rounded-full border border-border bg-surface active:opacity-75">
            <ArrowLeft size={18} color={theme.colors.text} />
          </Pressable>

          <View className="flex-1">
            <AppText variant="subtitle" weight="700" numberOfLines={1}>
              {displayName}
            </AppText>
            {showSubtitle ? (
              <AppText variant="caption" colorRole="muted" numberOfLines={1}>
                {decodedAddress}
              </AppText>
            ) : null}
          </View>

          {toastNote ? (
            <View className="rounded-full bg-accentMuted px-2.5 py-1">
              <AppText variant="caption" weight="600" colorRole="accent">
                {toastNote}
              </AppText>
            </View>
          ) : null}
        </View>
      )}

      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
        style={
          Platform.OS === 'android' && androidKeyboardHeight > 0
            ? { paddingBottom: androidKeyboardHeight }
            : undefined
        }>
        <FlatList
          data={messages}
          inverted
          keyExtractor={keyExtractor}
          renderItem={renderBubble}
          keyboardShouldPersistTaps="handled"
          onEndReached={handleLoadOlder}
          onEndReachedThreshold={0.35}
          initialNumToRender={14}
          maxToRenderPerBatch={12}
          updateCellsBatchingPeriod={16}
          windowSize={5}
          removeClippedSubviews={false}
          contentContainerStyle={{
            paddingVertical: 14,
            flexGrow: messages.length === 0 ? 1 : undefined,
          }}
          ListEmptyComponent={
            isLoading ? (
              <View className="flex-1 items-center justify-center">
                <ActivityIndicator size="small" color={theme.colors.textMuted} />
              </View>
            ) : (
              <View className="flex-1 items-center justify-center px-8">
                <AppText variant="body" colorRole="secondary" className="text-center">
                  No messages yet with {displayName}. Send a message below to start the
                  conversation.
                </AppText>
              </View>
            )
          }
          ListFooterComponent={
            isLoadingMore ? (
              <View className="py-2.5 items-center">
                <ActivityIndicator size="small" color={theme.colors.textMuted} />
              </View>
            ) : startedLabel ? (
              <AppText
                variant="caption"
                colorRole="muted"
                className="mb-3 text-center"
                style={THREAD_FOOTER_TEXT_STYLE}>
                {startedLabel}
              </AppText>
            ) : undefined
          }
        />

        {selectMode ? (
          <View className="flex-row items-center justify-around border-t border-border bg-surface px-2 py-2.5">
            <Pressable
              onPress={handleBulkToggleFav}
              disabled={selectedIds.size === 0}
              className="items-center gap-1 px-3 py-1.5 active:opacity-75 disabled:opacity-40">
              <Star
                size={18}
                color={theme.colors.primary}
                fill={allSelectedStarred ? theme.colors.primary : 'transparent'}
              />
              <AppText variant="caption" weight="600" colorRole="accent">
                {allSelectedStarred ? 'Unfav' : 'Add to Fav'}
              </AppText>
            </Pressable>

            <Pressable
              onPress={handleBulkCopy}
              disabled={selectedIds.size === 0}
              className="items-center gap-1 px-3 py-1.5 active:opacity-75 disabled:opacity-40">
              <Copy size={18} color={theme.colors.text} />
              <AppText variant="caption" weight="600">
                Copy
              </AppText>
            </Pressable>

            <Pressable
              onPress={handleBulkForward}
              disabled={selectedIds.size === 0}
              className="items-center gap-1 px-3 py-1.5 active:opacity-75 disabled:opacity-40">
              <Forward size={18} color={theme.colors.text} />
              <AppText variant="caption" weight="600">
                Forward
              </AppText>
            </Pressable>

            <Pressable
              onPress={() => confirmDeleteMessages(Array.from(selectedIds))}
              disabled={selectedIds.size === 0}
              className="items-center gap-1 px-3 py-1.5 active:opacity-75 disabled:opacity-40">
              <Trash2 size={18} color={theme.colors.negative} />
              <AppText variant="caption" weight="600" colorRole="negative">
                Delete
              </AppText>
            </Pressable>
          </View>
        ) : (
          <MessageComposer
            value={text}
            onChangeText={setText}
            attachedMedia={attachedMedia}
            onChangeMedia={setAttachedMedia}
            attachedContact={attachedContact}
            onChangeContact={setAttachedContact}
            contactDirectory={contactDirectory}
            sending={sending}
            onSend={handleSend}
          />
        )}
      </KeyboardAvoidingView>

      {/* Bubble Long-Press Action Sheet */}
      <Sheet
        visible={Boolean(actionMessage)}
        onClose={() => setActionMessage(null)}
        title="Message Actions"
        subtitle={actionMessage ? formatFullDate(actionMessage.receivedAt) : undefined}
        scrollable={false}>
        {actionMessage ? (
          <View className="gap-2 pb-2">
            <Pressable
              onPress={() => {
                const target = actionMessage;
                setActionMessage(null);
                handleCopyText(target.body).catch(() => {});
              }}
              className="flex-row items-center gap-3 rounded-2xl border border-border bg-elevated px-4 py-3.5 active:opacity-75">
              <Copy size={18} color={theme.colors.primary} />
              <AppText variant="body" weight="600">
                Copy
              </AppText>
            </Pressable>

            <Pressable
              onPress={() => {
                const target = actionMessage;
                setActionMessage(null);
                handleForwardText(target.body);
              }}
              className="flex-row items-center gap-3 rounded-2xl border border-border bg-elevated px-4 py-3.5 active:opacity-75">
              <Forward size={18} color={theme.colors.primary} />
              <AppText variant="body" weight="600">
                Forward
              </AppText>
            </Pressable>

            <Pressable
              onPress={() => {
                const target = actionMessage;
                setActionMessage(null);
                handleViewDetails(target).catch(() => {});
              }}
              className="flex-row items-center gap-3 rounded-2xl border border-border bg-elevated px-4 py-3.5 active:opacity-75">
              <Info size={18} color={theme.colors.primary} />
              <AppText variant="body" weight="600">
                View details
              </AppText>
            </Pressable>

            <Pressable
              onPress={async () => {
                const target = actionMessage;
                setActionMessage(null);
                Haptics.selectionAsync().catch(() => {});
                const nextStar = !target.isStarred;
                await setMessagesStarred([target.id], nextStar);
                bumpMessageVersion();
                showToast(nextStar ? 'Added to Fav' : 'Removed from Fav');
              }}
              className="flex-row items-center gap-3 rounded-2xl border border-border bg-elevated px-4 py-3.5 active:opacity-75">
              <Star
                size={18}
                color={theme.colors.primary}
                fill={actionMessage.isStarred ? theme.colors.primary : 'transparent'}
              />
              <AppText variant="body" weight="600">
                {actionMessage.isStarred ? 'Remove from Fav' : 'Add to Fav'}
              </AppText>
            </Pressable>

            <Pressable
              onPress={() => {
                const target = actionMessage;
                setActionMessage(null);
                Haptics.selectionAsync().catch(() => {});
                setSelectMode(true);
                setSelectedIds(new Set([target.id]));
              }}
              className="flex-row items-center gap-3 rounded-2xl border border-border bg-elevated px-4 py-3.5 active:opacity-75">
              <CheckSquare size={18} color={theme.colors.primary} />
              <AppText variant="body" weight="600">
                Select
              </AppText>
            </Pressable>

            <Pressable
              onPress={() => {
                const target = actionMessage;
                setActionMessage(null);
                confirmDeleteMessages([target.id]);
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

      {/* Message Details Sheet */}
      <Sheet
        visible={Boolean(detailsRow)}
        onClose={() => setDetailsRow(null)}
        title="Message Details"
        subtitle={detailsRow ? formatFullDate(detailsRow.receivedAt) : undefined}>
        {detailsRow ? (
          <View className="gap-3 pb-3">
            <View className="rounded-2xl border border-border bg-elevated p-3.5 gap-2">
              <View className="flex-row justify-between gap-4">
                <AppText variant="caption" colorRole="muted">
                  Type
                </AppText>
                <AppText variant="caption" weight="600">
                  {detailsRow.direction === 'outbound' ? 'Sent' : 'Received'}{' '}
                  {detailsRow.source.toUpperCase()}
                </AppText>
              </View>
              <View className="flex-row justify-between gap-4">
                <AppText variant="caption" colorRole="muted">
                  {detailsRow.direction === 'outbound' ? 'To' : 'From'}
                </AppText>
                <AppText variant="caption" weight="600">
                  {displayName} ({detailsRow.sender})
                </AppText>
              </View>
              <View className="flex-row justify-between gap-4">
                <AppText variant="caption" colorRole="muted">
                  Status
                </AppText>
                <AppText variant="caption" weight="600">
                  {detailsRow.deliveryStatus}
                </AppText>
              </View>
              <View className="flex-row justify-between gap-4">
                <AppText variant="caption" colorRole="muted">
                  Category
                </AppText>
                <AppText variant="caption" weight="600">
                  {detailsRow.bucket}
                </AppText>
              </View>
              <View className="flex-row justify-between gap-4">
                <AppText variant="caption" colorRole="muted">
                  Favorite
                </AppText>
                <AppText variant="caption" weight="600">
                  {detailsRow.isStarred ? 'Yes' : 'No'}
                </AppText>
              </View>
              <View className="flex-row justify-between gap-4">
                <AppText variant="caption" colorRole="muted">
                  System SMS ID
                </AppText>
                <AppText variant="caption" weight="600" tabular>
                  {detailsRow.systemSmsId ?? 'Local DB only'}
                </AppText>
              </View>
            </View>

            <View className="rounded-2xl border border-border bg-surface p-3.5">
              <AppText variant="caption" colorRole="muted" className="mb-1">
                Message Content
              </AppText>
              <AppText variant="body" className="leading-[20px]">
                {detailsRow.body}
              </AppText>
            </View>
          </View>
        ) : null}
      </Sheet>
    </SafeAreaView>
  );
}
