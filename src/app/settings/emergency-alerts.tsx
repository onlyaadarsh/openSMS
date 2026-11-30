import * as Haptics from 'expo-haptics';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckSquare,
  ExternalLink,
  MoreVertical,
  Radio,
  Trash2,
  X,
} from 'lucide-react-native';
import React, { memo, useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  FlatList,
  Pressable,
  RefreshControl,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText, Badge, Button, Card } from '@/components';
import {
  deleteEmergencyAlerts,
  type EmergencyAlertItem,
  loadEmergencyAlerts,
  openSystemEmergencyAlertsSettings,
} from '@/services';
import { useAppStore } from '@/store';
import { useTheme } from '@/theme';
import { type EmergencyAlertSeverity } from '@/utils/emergencyAlerts';
import { navigateBackSafe } from '@/utils/navigation';

function severityBadgeProps(severity: EmergencyAlertSeverity): {
  label: string;
  tone: 'negative' | 'warning' | 'accent' | 'neutral';
} {
  switch (severity) {
    case 'extreme':
      return { label: 'Extreme Alert', tone: 'negative' };
    case 'severe':
      return { label: 'Severe Alert', tone: 'warning' };
    case 'test':
      return { label: 'Test Broadcast', tone: 'neutral' };
    default:
      return { label: 'Gov Broadcast', tone: 'accent' };
  }
}

const ALERT_DATE_FORMATTER = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

function formatAlertDateTime(ms: number): string {
  return ALERT_DATE_FORMATTER.format(ms);
}

interface EmergencyAlertCardProps {
  item: EmergencyAlertItem;
  selectMode: boolean;
  isSelected: boolean;
  primaryColor: string;
  warningColor: string;
  negativeColor: string;
  onPrimaryColor: string;
  onPressCard: (key: string) => void;
  onLongPressCard: (key: string) => void;
  onDeleteCard: (item: EmergencyAlertItem) => void;
}

const EmergencyAlertCard = memo(function EmergencyAlertCard({
  item,
  selectMode,
  isSelected,
  primaryColor,
  warningColor,
  negativeColor,
  onPrimaryColor,
  onPressCard,
  onLongPressCard,
  onDeleteCard,
}: EmergencyAlertCardProps) {
  const badge = severityBadgeProps(item.severity);

  return (
    <Pressable
      onPress={selectMode ? () => onPressCard(item.key) : undefined}
      onLongPress={() => onLongPressCard(item.key)}
      className="active:opacity-85">
      <Card
        elevated
        padding="md"
        className={`gap-2.5 ${isSelected ? 'border-accent bg-accentMuted/30' : ''}`}>
        <View className="flex-row items-center justify-between gap-2">
          <View className="flex-row items-center gap-2">
            {selectMode ? (
              <View
                className={`h-5 w-5 items-center justify-center rounded-full border ${
                  isSelected
                    ? 'border-accent bg-accent'
                    : 'border-borderStrong bg-surface'
                }`}>
                {isSelected ? (
                  <Check size={12} color={onPrimaryColor} strokeWidth={2.5} />
                ) : null}
              </View>
            ) : (
              <AlertTriangle
                size={16}
                color={
                  badge.tone === 'negative'
                    ? negativeColor
                    : badge.tone === 'warning'
                      ? warningColor
                      : primaryColor
                }
              />
            )}
            <Badge label={badge.label} tone={badge.tone} />
          </View>

          <AppText variant="caption" colorRole="muted" tabular>
            {formatAlertDateTime(item.receivedAt)}
          </AppText>
        </View>

        <View className="gap-1">
          <AppText variant="body" weight="700">
            {item.title}
          </AppText>
          <AppText variant="body" colorRole="secondary" className="leading-5" selectable>
            {item.body}
          </AppText>
        </View>

        <View className="flex-row items-center justify-between border-t border-border pt-2">
          <AppText variant="caption" colorRole="muted">
            From: {item.sender}
          </AppText>
          {!selectMode ? (
            <Pressable
              onPress={() => onDeleteCard(item)}
              hitSlop={8}
              className="flex-row items-center gap-1 rounded-lg px-2 py-1 active:opacity-70">
              <Trash2 size={13} color={negativeColor} />
              <AppText variant="caption" weight="600" colorRole="negative">
                Delete
              </AppText>
            </Pressable>
          ) : null}
        </View>
      </Card>
    </Pressable>
  );
});

interface EmergencyAlertsListProps {
  alerts: EmergencyAlertItem[];
  selectMode: boolean;
  selectedKeys: Set<string>;
  refreshing: boolean;
  primaryColor: string;
  textColor: string;
  warningColor: string;
  negativeColor: string;
  onPrimaryColor: string;
  onRefresh: () => void;
  onPressCard: (key: string) => void;
  onLongPressCard: (key: string) => void;
  onDeleteCard: (item: EmergencyAlertItem) => void;
  onOpenSystemHistory: () => void;
}

const EmergencyAlertsList = memo(function EmergencyAlertsList({
  alerts,
  selectMode,
  selectedKeys,
  refreshing,
  primaryColor,
  textColor,
  warningColor,
  negativeColor,
  onPrimaryColor,
  onRefresh,
  onPressCard,
  onLongPressCard,
  onDeleteCard,
  onOpenSystemHistory,
}: EmergencyAlertsListProps) {
  const keyExtractor = useCallback((item: EmergencyAlertItem) => item.key, []);

  const renderItem = useCallback(
    ({ item }: { item: EmergencyAlertItem }) => (
      <EmergencyAlertCard
        item={item}
        selectMode={selectMode}
        isSelected={selectMode && selectedKeys.has(item.key)}
        primaryColor={primaryColor}
        warningColor={warningColor}
        negativeColor={negativeColor}
        onPrimaryColor={onPrimaryColor}
        onPressCard={onPressCard}
        onLongPressCard={onLongPressCard}
        onDeleteCard={onDeleteCard}
      />
    ),
    [
      selectMode,
      selectedKeys,
      primaryColor,
      warningColor,
      negativeColor,
      onPrimaryColor,
      onPressCard,
      onLongPressCard,
      onDeleteCard,
    ]
  );

  return (
    <FlatList
      data={alerts}
      extraData={{ selectMode, selectedKeys }}
      keyExtractor={keyExtractor}
      renderItem={renderItem}
      initialNumToRender={8}
      maxToRenderPerBatch={8}
      updateCellsBatchingPeriod={30}
      windowSize={5}
      removeClippedSubviews={false}
      contentContainerStyle={{
        padding: 16,
        gap: 12,
        flexGrow: alerts.length === 0 ? 1 : undefined,
        paddingBottom: selectMode ? 96 : 32,
      }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor={primaryColor}
        />
      }
      ListEmptyComponent={
        <View className="flex-1 items-center justify-center px-6">
          <View className="h-14 w-14 items-center justify-center rounded-2xl border border-border bg-elevated">
            <Radio size={26} color={primaryColor} />
          </View>
          <AppText variant="subtitle" weight="700" className="mt-4 text-center">
            No emergency alerts
          </AppText>
          <AppText
            variant="caption"
            colorRole="secondary"
            className="mt-1.5 text-center leading-5">
            Government weather warnings, public safety notices, and NDMA / Wireless Emergency Alerts received on your device appear here.
          </AppText>
          <View className="mt-5">
            <Button
              label="System alert history"
              variant="secondary"
              size="sm"
              icon={<ExternalLink size={14} color={textColor} />}
              onPress={onOpenSystemHistory}
            />
          </View>
        </View>
      }
    />
  );
});

export default function EmergencyAlertsScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();

  const dismissedIds = useAppStore((s) => s.dismissedEmergencyAlertIds);
  const dismissEmergencyAlerts = useAppStore((s) => s.dismissEmergencyAlerts);
  const bumpDataVersion = useAppStore((s) => s.bumpDataVersion);
  const messageVersion = useAppStore((s) => s.messageVersion);

  const [alerts, setAlerts] = useState<EmergencyAlertItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [menuVisible, setMenuVisible] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set());

  const fetchAlerts = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      try {
        const rows = await loadEmergencyAlerts(dismissedIds);
        setAlerts(rows);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [dismissedIds]
  );

  useEffect(() => {
    fetchAlerts(false);
  }, [fetchAlerts, messageVersion]);

  useEffect(() => {
    if (!menuVisible) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setMenuVisible(false);
      return true;
    });
    return () => sub.remove();
  }, [menuVisible]);

  const exitSelectMode = useCallback(() => {
    setSelectMode(false);
    setSelectedKeys(new Set());
  }, []);

  const toggleSelectKey = useCallback((key: string) => {
    Haptics.selectionAsync().catch(() => {});
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  }, []);

  const handleLongPressCard = useCallback(
    (key: string) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      if (!selectMode) {
        setSelectMode(true);
        setSelectedKeys(new Set([key]));
      } else {
        toggleSelectKey(key);
      }
    },
    [selectMode, toggleSelectKey]
  );

  const performDelete = useCallback(
    async (targets: EmergencyAlertItem[]) => {
      if (targets.length === 0) return;
      const { dismissedBroadcastIds } = await deleteEmergencyAlerts(targets);
      if (dismissedBroadcastIds.length > 0) {
        dismissEmergencyAlerts(dismissedBroadcastIds);
      }
      const deletedKeySet = new Set(targets.map((a) => a.key));
      setAlerts((prev) => prev.filter((a) => !deletedKeySet.has(a.key)));
      exitSelectMode();
      bumpDataVersion();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    },
    [dismissEmergencyAlerts, exitSelectMode, bumpDataVersion]
  );

  const confirmDeleteAlerts = useCallback(
    (targets: EmergencyAlertItem[], all = false) => {
      if (targets.length === 0) return;
      Alert.alert(
        all
          ? 'Delete all emergency alerts?'
          : targets.length === 1
            ? 'Delete emergency alert?'
            : `Delete ${targets.length} emergency alerts?`,
        'Selected government broadcast alerts will be removed from openSMS (and your system SMS store when applicable).',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Delete',
            style: 'destructive',
            onPress: () => {
              performDelete(targets).catch(() => {});
            },
          },
        ]
      );
    },
    [performDelete]
  );

  const handleDeleteSingle = useCallback(
    (item: EmergencyAlertItem) => {
      confirmDeleteAlerts([item], false);
    },
    [confirmDeleteAlerts]
  );

  const handleDeleteSelected = useCallback(() => {
    const targets = alerts.filter((a) => selectedKeys.has(a.key));
    confirmDeleteAlerts(targets, false);
  }, [alerts, selectedKeys, confirmDeleteAlerts]);

  const handleRefresh = useCallback(() => {
    fetchAlerts(true);
  }, [fetchAlerts]);

  const handleOpenSystemHistory = useCallback(() => {
    openSystemEmergencyAlertsSettings().catch(() => {});
  }, []);

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-bg">
      {/* Header */}
      <View className="flex-row items-center justify-between border-b border-border px-4 py-3">
        {selectMode ? (
          <>
            <View className="flex-row items-center gap-3">
              <Pressable
                onPress={exitSelectMode}
                hitSlop={10}
                className="h-9 w-9 items-center justify-center rounded-full border border-border bg-surface active:opacity-75">
                <X size={18} color={theme.colors.text} />
              </Pressable>
              <AppText variant="subtitle" weight="700">
                {selectedKeys.size} selected
              </AppText>
            </View>
            <Pressable
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                if (selectedKeys.size === alerts.length) {
                  setSelectedKeys(new Set());
                } else {
                  setSelectedKeys(new Set(alerts.map((a) => a.key)));
                }
              }}
              className="rounded-full border border-border bg-surface px-3 py-1.5 active:opacity-75">
              <AppText variant="caption" weight="600" colorRole="accent">
                {selectedKeys.size === alerts.length ? 'Clear all' : 'Select all'}
              </AppText>
            </Pressable>
          </>
        ) : (
          <>
            <View className="flex-1 flex-row items-center gap-3">
              <Pressable
                onPress={navigateBackSafe}
                hitSlop={10}
                className="h-9 w-9 items-center justify-center rounded-full border border-border bg-surface active:opacity-75">
                <ArrowLeft size={18} color={theme.colors.text} />
              </Pressable>
              <View className="flex-1">
                <AppText variant="subtitle" weight="700">
                  Emergency alerts
                </AppText>
                <AppText variant="caption" colorRole="secondary" numberOfLines={1}>
                  Government & wireless emergency broadcasts
                </AppText>
              </View>
            </View>

            <Pressable
              onPress={() => {
                setMenuVisible((prev) => !prev);
                Haptics.selectionAsync().catch(() => {});
              }}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 6 }}
              accessibilityLabel="Broadcast options"
              style={({ pressed }) => ({
                height: 36,
                width: 36,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 18,
                borderWidth: 1,
                borderColor: theme.colors.border,
                backgroundColor: theme.colors.surface,
                opacity: pressed ? 0.7 : 1,
              })}>
              <MoreVertical size={18} color={theme.colors.text} />
            </Pressable>
          </>
        )}
      </View>

      {loading ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator size="small" color={theme.colors.primary} />
        </View>
      ) : (
        <EmergencyAlertsList
          alerts={alerts}
          selectMode={selectMode}
          selectedKeys={selectedKeys}
          refreshing={refreshing}
          primaryColor={theme.colors.primary}
          textColor={theme.colors.text}
          warningColor={theme.colors.warning}
          negativeColor={theme.colors.negative}
          onPrimaryColor={theme.colors.onPrimary}
          onRefresh={handleRefresh}
          onPressCard={toggleSelectKey}
          onLongPressCard={handleLongPressCard}
          onDeleteCard={handleDeleteSingle}
          onOpenSystemHistory={handleOpenSystemHistory}
        />
      )}

      {/* Selection Delete Bar */}
      {selectMode ? (
        <View
          className="border-t border-border bg-surface px-4 pt-3"
          style={{ paddingBottom: Math.max(insets.bottom, 12) }}>
          <Button
            label={
              selectedKeys.size > 0
                ? `Delete (${selectedKeys.size})`
                : 'Select alerts to delete'
            }
            variant="danger"
            icon={<Trash2 size={16} color={theme.colors.negative} />}
            disabled={selectedKeys.size === 0}
            onPress={handleDeleteSelected}
            fullWidth
          />
        </View>
      ) : null}

      {/* Top-Right 3-Dot Overflow Menu (pre-mounted zero-latency overlay) */}
      <View
        pointerEvents={menuVisible ? 'auto' : 'none'}
        importantForAccessibility={menuVisible ? 'auto' : 'no-hide-descendants'}
        style={{
          position: 'absolute',
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          zIndex: 50,
          opacity: menuVisible ? 1 : 0,
        }}>
        <Pressable
          onPress={() => setMenuVisible(false)}
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.2)',
          }}
        />
        <View
          style={{
            marginTop: insets.top + 56,
            marginRight: 16,
            width: 224,
            alignSelf: 'flex-end',
            borderRadius: 16,
            borderWidth: 1,
            borderColor: theme.colors.border,
            backgroundColor: theme.colors.surface,
            elevation: 8,
            overflow: 'hidden',
          }}>
          <Pressable
            onPress={() => {
              setMenuVisible(false);
              if (alerts.length === 0) return;
              setSelectMode(true);
              setSelectedKeys(new Set());
            }}
            disabled={alerts.length === 0}
            className="flex-row items-center gap-3 border-b border-border px-4 py-3.5 active:opacity-70 disabled:opacity-40">
            <CheckSquare size={17} color={theme.colors.text} />
            <AppText variant="body" weight="600">
              Select & delete
            </AppText>
          </Pressable>

          <Pressable
            onPress={() => {
              setMenuVisible(false);
              confirmDeleteAlerts(alerts, true);
            }}
            disabled={alerts.length === 0}
            className="flex-row items-center gap-3 border-b border-border px-4 py-3.5 active:opacity-70 disabled:opacity-40">
            <Trash2 size={17} color={theme.colors.negative} />
            <AppText variant="body" weight="600" colorRole="negative">
              Delete all alerts
            </AppText>
          </Pressable>

          <Pressable
            onPress={() => {
              setMenuVisible(false);
              openSystemEmergencyAlertsSettings().catch(() => {});
            }}
            className="flex-row items-center gap-3 px-4 py-3.5 active:opacity-70">
            <ExternalLink size={17} color={theme.colors.primary} />
            <AppText variant="body" weight="600">
              Alert settings
            </AppText>
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}
