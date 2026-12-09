import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import {
  Camera,
  Check,
  ChevronDown,
  Image as ImageIcon,
  MessageSquareText,
  Plus,
  Search,
  SendHorizontal,
  Smartphone,
  UserPlus,
  UserRound,
  X,
} from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import {
  Image,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  View,
} from 'react-native';

import { appConfig } from '@/config';
import {
  type DeviceContactEntry,
  ensureDefaultSmsPromptResolved,
  useContactDirectory,
  useSimCards,
} from '@/services';
import { useTheme } from '@/theme';

import { AppText, Button, Sheet } from './ui';

export interface MediaAttachment {
  uri: string;
  mimeType?: string | null;
  label?: string;
}

export interface ContactAttachment {
  name: string;
  phoneNumber: string;
}

interface MessageComposerProps {
  value: string;
  onChangeText: (text: string) => void;
  attachedMedia: MediaAttachment | null;
  onChangeMedia: (media: MediaAttachment | null) => void;
  attachedContact: ContactAttachment | null;
  onChangeContact: (contact: ContactAttachment | null) => void;
  contactDirectory?: {
    contacts: DeviceContactEntry[];
    permissionGranted: boolean;
    requestAndLoad: () => Promise<boolean>;
  };
  sending?: boolean;
  disabled?: boolean;
  placeholder?: string;
  onSend: () => void;
}

export function MessageComposer({
  value,
  onChangeText,
  attachedMedia,
  onChangeMedia,
  attachedContact,
  onChangeContact,
  contactDirectory,
  sending = false,
  disabled = false,
  placeholder = 'Text message',
  onSend,
}: MessageComposerProps) {
  const { theme } = useTheme();
  const internalDirectory = useContactDirectory(!contactDirectory);
  const { contacts, permissionGranted, requestAndLoad } = contactDirectory ?? internalDirectory;
  const {
    sims,
    hasPermission: hasSimPermission,
    defaultSubscriptionId,
    selectedSubscriptionId,
    badgeLabel: simBadgeLabel,
    setSelectedSubscriptionId,
    refresh: refreshSims,
    requestPermissionAndRefresh: requestSimPermission,
  } = useSimCards();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerMode, setDrawerMode] = useState<'menu' | 'contacts' | 'snippets' | 'sims'>('menu');
  const [contactQuery, setContactQuery] = useState('');

  const canSend =
    !sending &&
    !disabled &&
    (value.trim().length > 0 || Boolean(attachedMedia) || Boolean(attachedContact));

  const filteredContacts = useMemo(() => {
    if (!drawerOpen || drawerMode !== 'contacts') return [];
    const q = contactQuery.trim().toLowerCase();
    if (!q) return contacts.slice(0, appConfig.ui.messageComposerContactLimit);
    return contacts
      .filter(
        (c) => c.name.toLowerCase().includes(q) || c.phoneNumber.toLowerCase().includes(q)
      )
      .slice(0, appConfig.ui.messageComposerContactLimit);
  }, [contacts, contactQuery, drawerOpen, drawerMode]);

  const handlePickImage = async () => {
    Haptics.selectionAsync().catch(() => {});
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.75,
      allowsMultipleSelection: false,
    });
    if (!res.canceled && res.assets[0]) {
      const asset = res.assets[0];
      onChangeMedia({
        uri: asset.uri,
        mimeType: asset.mimeType ?? 'image/jpeg',
        label: asset.fileName ?? 'Photo',
      });
      setDrawerOpen(false);
    }
  };

  const handleTakePhoto = async () => {
    Haptics.selectionAsync().catch(() => {});
    if (Platform.OS === 'android') {
      await ensureDefaultSmsPromptResolved();
    }
    const camPerm = await ImagePicker.requestCameraPermissionsAsync();
    if (!camPerm.granted) return;
    const res = await ImagePicker.launchCameraAsync({
      quality: 0.75,
    });
    if (!res.canceled && res.assets[0]) {
      const asset = res.assets[0];
      onChangeMedia({
        uri: asset.uri,
        mimeType: asset.mimeType ?? 'image/jpeg',
        label: 'Camera Photo',
      });
      setDrawerOpen(false);
    }
  };

  const handleOpenContacts = async () => {
    Haptics.selectionAsync().catch(() => {});
    if (!permissionGranted) {
      await requestAndLoad();
    }
    setContactQuery('');
    setDrawerMode('contacts');
  };

  const handleSelectContact = (entry: DeviceContactEntry) => {
    Haptics.selectionAsync().catch(() => {});
    onChangeContact({ name: entry.name, phoneNumber: entry.phoneNumber });
    setDrawerOpen(false);
    setDrawerMode('menu');
  };

  const handleSelectSnippet = (snippet: string) => {
    Haptics.selectionAsync().catch(() => {});
    const next = value.trim() ? `${value.trimEnd()} ${snippet}` : snippet;
    onChangeText(next);
    setDrawerOpen(false);
    setDrawerMode('menu');
  };

  const handleOpenSimSelector = async () => {
    Haptics.selectionAsync().catch(() => {});
    if (!hasSimPermission) {
      await requestSimPermission();
    } else {
      refreshSims(true).catch(() => {});
    }
    setDrawerMode('sims');
    setDrawerOpen(true);
  };

  return (
    <>
      <View className="border-t border-border bg-bg px-3 pt-2 pb-2.5">
        {/* Selected Attachment Previews */}
        {attachedMedia || attachedContact ? (
          <View className="mb-2 flex-row flex-wrap gap-2 px-1">
            {attachedMedia ? (
              <View className="flex-row items-center gap-2 rounded-2xl border border-border bg-surface p-1.5 pr-2.5">
                <Image
                  source={{ uri: attachedMedia.uri }}
                  className="h-11 w-11 rounded-xl bg-elevated"
                />
                <View className="max-w-[140px]">
                  <AppText variant="caption" weight="600" numberOfLines={1}>
                    {attachedMedia.label ?? 'Photo'}
                  </AppText>
                  <AppText variant="caption" colorRole="muted" style={{ fontSize: 10 }}>
                    MMS attachment
                  </AppText>
                </View>
                <Pressable
                  onPress={() => onChangeMedia(null)}
                  hitSlop={8}
                  className="h-6 w-6 items-center justify-center rounded-full bg-elevated">
                  <X size={13} color={theme.colors.textSecondary} />
                </Pressable>
              </View>
            ) : null}

            {attachedContact ? (
              <View className="flex-row items-center gap-2 rounded-2xl border border-border bg-surface px-2.5 py-2">
                <View className="h-7 w-7 items-center justify-center rounded-full bg-accentMuted">
                  <UserRound size={14} color={theme.colors.primary} />
                </View>
                <View className="max-w-[160px]">
                  <AppText variant="caption" weight="600" numberOfLines={1}>
                    {attachedContact.name}
                  </AppText>
                  <AppText variant="caption" colorRole="muted" style={{ fontSize: 10 }}>
                    {attachedContact.phoneNumber}
                  </AppText>
                </View>
                <Pressable
                  onPress={() => onChangeContact(null)}
                  hitSlop={8}
                  className="h-6 w-6 items-center justify-center rounded-full bg-elevated">
                  <X size={13} color={theme.colors.textSecondary} />
                </Pressable>
              </View>
            ) : null}
          </View>
        ) : null}

        {/* Composer Bar: + Left | Multiline Input + In-Box Operator Button | Send Right */}
        <View className="flex-row items-end gap-2">
          <Pressable
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              setDrawerMode('menu');
              setDrawerOpen(true);
            }}
            accessibilityLabel="Add attachment"
            className="h-11 w-11 items-center justify-center rounded-full border border-border bg-surface active:opacity-75">
            <Plus size={20} color={theme.colors.text} strokeWidth={2.1} />
          </Pressable>

          <View className="min-h-[44px] max-h-[120px] flex-1 flex-row items-end rounded-3xl border border-border bg-surface py-1.5 pl-3.5 pr-1.5">
            <TextInput
              value={value}
              onChangeText={onChangeText}
              placeholder={placeholder}
              placeholderTextColor={theme.colors.textMuted}
              multiline
              textAlignVertical="center"
              style={{
                minHeight: 30,
                paddingTop: Platform.OS === 'android' ? 4 : 5,
                paddingBottom: Platform.OS === 'android' ? 4 : 5,
                includeFontPadding: false,
              }}
              className="max-h-[96px] flex-1 pr-1.5 text-[15px] leading-[20px] text-fg"
            />

            <Pressable
              onPress={handleOpenSimSelector}
              hitSlop={6}
              accessibilityLabel="Change SIM operator"
              className="mb-[1px] h-[30px] flex-row items-center gap-1 rounded-full border border-border bg-elevated px-2.5 active:opacity-75">
              <AppText
                variant="caption"
                weight="700"
                colorRole="accent"
                style={{ fontSize: 11 }}
                numberOfLines={1}>
                {simBadgeLabel}
              </AppText>
              <ChevronDown size={12} color={theme.colors.textSecondary} strokeWidth={2.2} />
            </Pressable>
          </View>

          <Pressable
            onPress={() => {
              if (!canSend) return;
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              onSend();
            }}
            disabled={!canSend}
            accessibilityLabel="Send message"
            className={`h-11 w-11 items-center justify-center rounded-full ${
              canSend ? 'bg-accent active:opacity-80' : 'border border-border bg-elevated'
            }`}>
            <SendHorizontal
              size={18}
              color={canSend ? theme.colors.onPrimary : theme.colors.textMuted}
              strokeWidth={2}
            />
          </Pressable>
        </View>
      </View>

      {/* Attachment & SIM Selector Drawer */}
      <Sheet
        visible={drawerOpen}
        onClose={() => {
          setDrawerOpen(false);
          setDrawerMode('menu');
        }}
        title={
          drawerMode === 'contacts'
            ? 'Share Contact'
            : drawerMode === 'snippets'
              ? 'Quick Text'
              : drawerMode === 'sims'
                ? 'Choose SIM Operator'
                : 'Attach to Message'
        }>
        {drawerMode === 'menu' ? (
          <View className="gap-3 pb-2">
            <View className="flex-row gap-3">
              <Pressable
                onPress={handlePickImage}
                className="flex-1 items-center justify-center gap-2 rounded-2xl border border-border bg-elevated px-3 py-4 active:opacity-75">
                <View className="h-11 w-11 items-center justify-center rounded-full bg-accentMuted">
                  <ImageIcon size={20} color={theme.colors.primary} />
                </View>
                <AppText variant="body" weight="600" className="text-center">
                  Gallery
                </AppText>
                <AppText variant="caption" colorRole="muted" className="text-center">
                  Image via MMS
                </AppText>
              </Pressable>

              <Pressable
                onPress={handleTakePhoto}
                className="flex-1 items-center justify-center gap-2 rounded-2xl border border-border bg-elevated px-3 py-4 active:opacity-75">
                <View className="h-11 w-11 items-center justify-center rounded-full bg-accentMuted">
                  <Camera size={20} color={theme.colors.primary} />
                </View>
                <AppText variant="body" weight="600" className="text-center">
                  Camera
                </AppText>
                <AppText variant="caption" colorRole="muted" className="text-center">
                  Take a photo
                </AppText>
              </Pressable>
            </View>

            <View className="flex-row gap-3">
              <Pressable
                onPress={handleOpenContacts}
                className="flex-1 items-center justify-center gap-2 rounded-2xl border border-border bg-elevated px-3 py-4 active:opacity-75">
                <View className="h-11 w-11 items-center justify-center rounded-full bg-accentMuted">
                  <UserPlus size={20} color={theme.colors.primary} />
                </View>
                <AppText variant="body" weight="600" className="text-center">
                  Contact
                </AppText>
                <AppText variant="caption" colorRole="muted" className="text-center">
                  Share name & number
                </AppText>
              </Pressable>

              <Pressable
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setDrawerMode('snippets');
                }}
                className="flex-1 items-center justify-center gap-2 rounded-2xl border border-border bg-elevated px-3 py-4 active:opacity-75">
                <View className="h-11 w-11 items-center justify-center rounded-full bg-accentMuted">
                  <MessageSquareText size={20} color={theme.colors.primary} />
                </View>
                <AppText variant="body" weight="600" className="text-center">
                  Quick Text
                </AppText>
                <AppText variant="caption" colorRole="muted" className="text-center">
                  Standard replies
                </AppText>
              </Pressable>
            </View>
          </View>
        ) : drawerMode === 'sims' ? (
          <View className="gap-3 pb-2">
            {!hasSimPermission ? (
              <View className="items-center gap-3 rounded-2xl border border-border bg-elevated p-4">
                <View className="h-11 w-11 items-center justify-center rounded-full bg-accentMuted">
                  <Smartphone size={20} color={theme.colors.primary} />
                </View>
                <AppText variant="body" weight="600" className="text-center">
                  Allow Phone State Access
                </AppText>
                <AppText variant="caption" colorRole="secondary" className="text-center">
                  Needed to detect SIM 1 & SIM 2 carrier names (Jio, Airtel, Vi) and route outgoing
                  SMS through your selected SIM.
                </AppText>
                <Button
                  label="Allow SIM Selection"
                  onPress={requestSimPermission}
                  fullWidth
                />
              </View>
            ) : sims.length === 0 ? (
              <View className="items-center gap-2 rounded-2xl border border-border bg-elevated p-4">
                <AppText variant="body" weight="600" className="text-center">
                  No active SIM cards detected
                </AppText>
                <AppText variant="caption" colorRole="secondary" className="text-center">
                  Messages will use the device default SMS operator.
                </AppText>
                <Button
                  label="Refresh SIMs"
                  variant="secondary"
                  onPress={() => refreshSims(true)}
                  fullWidth
                />
              </View>
            ) : (
              sims.map((sim) => {
                const isSelected = sim.subscriptionId === selectedSubscriptionId;
                const isSystemDefault =
                  sim.subscriptionId === defaultSubscriptionId || sim.isDefault;
                return (
                  <Pressable
                    key={sim.subscriptionId}
                    onPress={() => {
                      Haptics.selectionAsync().catch(() => {});
                      setSelectedSubscriptionId(sim.subscriptionId);
                      setDrawerOpen(false);
                      setDrawerMode('menu');
                    }}
                    className={`flex-row items-center gap-3 rounded-2xl border p-3.5 active:opacity-75 ${
                      isSelected
                        ? 'border-accent bg-accentMuted'
                        : 'border-border bg-elevated'
                    }`}>
                    <View
                      className={`h-10 w-10 items-center justify-center rounded-full border ${
                        isSelected
                          ? 'border-accent bg-accent'
                          : 'border-border bg-surface'
                      }`}>
                      <AppText
                        variant="body"
                        weight="700"
                        colorRole={isSelected ? 'onPrimary' : 'primary'}
                        tabular>
                        {sim.slotIndex}
                      </AppText>
                    </View>

                    <View className="flex-1">
                      <AppText variant="body" weight="700">
                        {sim.carrierName}
                      </AppText>
                      <AppText variant="caption" colorRole="secondary">
                        SIM {sim.slotIndex}
                        {sim.displayName && sim.displayName !== sim.carrierName
                          ? ` · ${sim.displayName}`
                          : ''}
                        {isSystemDefault ? ' · System default' : ''}
                      </AppText>
                    </View>

                    {isSelected ? (
                      <Check size={18} color={theme.colors.primary} strokeWidth={2.4} />
                    ) : null}
                  </Pressable>
                );
              })
            )}
          </View>
        ) : drawerMode === 'contacts' ? (
          <View className="gap-3">
            <View className="h-10 flex-row items-center gap-2 rounded-xl border border-border bg-elevated px-3">
              <Search size={15} color={theme.colors.textMuted} />
              <TextInput
                value={contactQuery}
                onChangeText={setContactQuery}
                placeholder="Search contacts..."
                placeholderTextColor={theme.colors.textMuted}
                className="flex-1 text-[14px] text-fg"
              />
            </View>

            {!permissionGranted ? (
              <View className="items-center gap-2 rounded-2xl border border-border bg-elevated p-4">
                <AppText variant="body" colorRole="secondary" className="text-center">
                  Contacts access is needed to pick a phone number to share.
                </AppText>
                <Button label="Allow Contacts" onPress={requestAndLoad} />
              </View>
            ) : (
              <ScrollView className="max-h-[280px]">
                {filteredContacts.map((c) => (
                  <Pressable
                    key={c.id}
                    onPress={() => handleSelectContact(c)}
                    className="flex-row items-center justify-between border-b border-border py-2.5 active:opacity-75">
                    <View>
                      <AppText variant="body" weight="600">
                        {c.name}
                      </AppText>
                      <AppText variant="caption" colorRole="secondary">
                        {c.phoneNumber}
                      </AppText>
                    </View>
                    <AppText variant="caption" weight="600" colorRole="accent">
                      Attach
                    </AppText>
                  </Pressable>
                ))}
              </ScrollView>
            )}

            <Button
              label="Back"
              variant="secondary"
              onPress={() => setDrawerMode('menu')}
              fullWidth
            />
          </View>
        ) : (
          <View className="gap-2">
            {appConfig.ui.quickReplySnippets.map((snippet) => (
              <Pressable
                key={snippet}
                onPress={() => handleSelectSnippet(snippet)}
                className="rounded-xl border border-border bg-elevated px-3.5 py-3 active:opacity-75">
                <AppText variant="body">{snippet}</AppText>
              </Pressable>
            ))}
            <Button
              label="Back"
              variant="secondary"
              onPress={() => setDrawerMode('menu')}
              fullWidth
              className="mt-1"
            />
          </View>
        )}
      </Sheet>
    </>
  );
}
