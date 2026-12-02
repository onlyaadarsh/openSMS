import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, Check, Plus, Search, UserCheck, Users, X } from 'lucide-react-native';
import React, { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  AppText,
  Button,
  type ContactAttachment,
  type MediaAttachment,
  MessageComposer,
  Sheet,
} from '@/components';
import {
  type DeviceContactEntry,
  launchSystemMmsFallback,
  sendConversationMessage,
  useContactDirectory,
} from '@/services';
import { appConfig } from '@/config';
import { useAppStore } from '@/store';
import { useTheme } from '@/theme';
import { useAndroidKeyboardHeight } from '@/utils/keyboard';
import { navigateBackSafe } from '@/utils/navigation';
import { getContactInitials, normalizeThreadAddress } from '@/utils/phone';

interface RecipientChip {
  address: string;
  label: string;
}

export default function ComposeScreen() {
  const { theme } = useTheme();
  const bumpMessageVersion = useAppStore((s) => s.bumpMessageVersion);
  const preferredSimSubscriptionId = useAppStore((s) => s.preferredSimSubscriptionId);
  const androidKeyboardHeight = useAndroidKeyboardHeight();
  const params = useLocalSearchParams<{ body?: string }>();
  const { contacts, permissionGranted, requestAndLoad } = useContactDirectory();

  const [query, setQuery] = useState('');
  const [contactsOpen, setContactsOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerQuery, setDrawerQuery] = useState('');
  const [recipients, setRecipients] = useState<RecipientChip[]>([]);
  const [text, setText] = useState(params.body ?? '');

  React.useEffect(() => {
    if (typeof params.body === 'string' && params.body.length > 0) {
      setText(params.body);
    }
  }, [params.body]);
  const [attachedMedia, setAttachedMedia] = useState<MediaAttachment | null>(null);
  const [attachedContact, setAttachedContact] = useState<ContactAttachment | null>(null);
  const [sending, setSending] = useState(false);

  const selectedAddresses = useMemo(
    () => new Set(recipients.map((r) => normalizeThreadAddress(r.address))),
    [recipients]
  );

  const filteredContacts = useMemo(() => {
    if (!contactsOpen) return [];
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return contacts
      .filter(
        (c) => c.name.toLowerCase().includes(q) || c.phoneNumber.toLowerCase().includes(q)
      )
      .slice(0, appConfig.ui.composeContactSearchLimit);
  }, [contacts, query, contactsOpen]);

  const drawerContacts = useMemo(() => {
    if (!drawerOpen) return [];
    const q = drawerQuery.trim().toLowerCase();
    if (!q) return contacts;
    return contacts.filter(
      (c) => c.name.toLowerCase().includes(q) || c.phoneNumber.toLowerCase().includes(q)
    );
  }, [contacts, drawerQuery, drawerOpen]);

  const rawTypedDigits = useMemo(() => {
    const clean = query.trim();
    const digits = clean.replace(/\D/g, '');
    return digits.length >= 3 ? clean : '';
  }, [query]);

  const handleQueryChange = useCallback((next: string) => {
    setQuery(next);
    setContactsOpen(next.trim().length > 1);
  }, []);

  const handleOpenContactDrawer = useCallback(() => {
    Haptics.selectionAsync().catch(() => { });
    Keyboard.dismiss();
    setContactsOpen(false);
    setDrawerQuery('');
    setDrawerOpen(true);
  }, []);

  const addRecipient = useCallback(
    (address: string, label?: string) => {
      const norm = normalizeThreadAddress(address);
      if (norm && !selectedAddresses.has(norm)) {
        Haptics.selectionAsync().catch(() => { });
        setRecipients((prev) => [...prev, { address: norm, label: label || norm }]);
      }
      setQuery('');
      setContactsOpen(false);
    },
    [selectedAddresses]
  );

  const toggleDrawerRecipient = useCallback((entry: DeviceContactEntry) => {
    const norm = normalizeThreadAddress(entry.normalizedAddress);
    if (!norm) return;
    Haptics.selectionAsync().catch(() => { });
    setRecipients((prev) => {
      const exists = prev.some((r) => normalizeThreadAddress(r.address) === norm);
      if (exists) {
        return prev.filter((r) => normalizeThreadAddress(r.address) !== norm);
      }
      return [...prev, { address: norm, label: entry.name || norm }];
    });
  }, []);

  const removeRecipient = useCallback((address: string) => {
    Haptics.selectionAsync().catch(() => { });
    setRecipients((prev) => prev.filter((r) => r.address !== address));
  }, []);

  const handleSend = async () => {
    if (sending) return;

    const addresses = recipients.map((r) => r.address);

    if (addresses.length === 0 && rawTypedDigits) {
      addresses.push(normalizeThreadAddress(rawTypedDigits));
    }

    if (addresses.length === 0) return;

    let combinedBody = text.trim();

    if (attachedContact) {
      const line = `${attachedContact.name}: ${attachedContact.phoneNumber}`;
      combinedBody = combinedBody
        ? `${combinedBody}\n${line}`
        : line;
    }

    const mediaSnapshot = attachedMedia;

    const target = recipients[0]?.address ?? addresses[0];
    const targetName = recipients[0]?.label ?? target;

    Keyboard.dismiss();
    setContactsOpen(false);
    setSending(true);

    // Start sending without blocking navigation.
    const sendPromise = sendConversationMessage({
      addresses,
      body: combinedBody,
      mediaUri: mediaSnapshot?.uri ?? null,
      mediaMimeType: mediaSnapshot?.mimeType ?? null,
      subscriptionId: preferredSimSubscriptionId,
    });

    router.replace({
      pathname: "/chat/[address]",
      params: {
        address: encodeURIComponent(target),
        name: targetName,
      },
    });

    try {
      const outcome = await sendPromise;

      bumpMessageVersion();

      if (!outcome.ok) {
        if (outcome.carrierFallbackAvailable) {
          Alert.alert(
            "Carrier MMS Unavailable",
            outcome.errorMessage ||
            "Carrier MMSC could not send this media directly. Open system MMS?",
            [
              { text: "Cancel", style: "cancel" },
              {
                text: "Open System MMS",
                onPress: () => {
                  launchSystemMmsFallback(
                    addresses,
                    combinedBody,
                    mediaSnapshot?.uri ?? null
                  ).catch(() => { });
                },
              },
            ]
          );
        } else {
          Alert.alert(
            "Message Not Sent",
            outcome.errorMessage || "Unable to send message."
          );
        }
      }
    } catch (error) {
      console.error("Message sending failed:", error);
      Alert.alert("Message Not Sent", "Unable to send message.");
    } finally {
      setSending(false);
    }
  };

  // const handleSend = async () => {
  //   if (sending) return;
  //   const addresses = recipients.map((r) => r.address);
  //   if (addresses.length === 0 && rawTypedDigits) {
  //     addresses.push(normalizeThreadAddress(rawTypedDigits));
  //   }
  //   if (addresses.length === 0) return;

  //   let combinedBody = text.trim();
  //   if (attachedContact) {
  //     const line = `${attachedContact.name}: ${attachedContact.phoneNumber}`;
  //     combinedBody = combinedBody ? `${combinedBody}\n${line}` : line;
  //   }

  //   const mediaSnapshot = attachedMedia;
  //   Keyboard.dismiss();
  //   setContactsOpen(false);
  //   setSending(true);
  //   try {
  //     // Little timeout to prevent race condition with backgroundSMSUpdate
  //     const target = recipients[0]?.address ?? addresses[0];
  //     const targetName = recipients[0]?.label ?? target;
  //     router.replace({
  //       pathname: '/chat/[address]',
  //       params: {
  //         address: encodeURIComponent(target),
  //         name: targetName,
  //       },
  //     });

  //     setTimeout(async () => {
  //       const outcome = await sendConversationMessage({
  //         addresses,
  //         body: combinedBody,
  //         mediaUri: mediaSnapshot?.uri ?? null,
  //         mediaMimeType: mediaSnapshot?.mimeType ?? null,
  //         subscriptionId: preferredSimSubscriptionId,
  //       });

  //       if (outcome.ok) {
  //         setTimeout(() => {
  //           bumpMessageVersion();
  //         }, 350);

  //       } else if (outcome.carrierFallbackAvailable) {
  //         bumpMessageVersion();
  //         Alert.alert(
  //           'Carrier MMS Unavailable',
  //           outcome.errorMessage ||
  //           'Carrier MMSC could not send this media directly. Open system MMS?',
  //           [
  //             { text: 'Cancel', style: 'cancel' },
  //             {
  //               text: 'Open System MMS',
  //               onPress: () => {
  //                 launchSystemMmsFallback(
  //                   addresses,
  //                   combinedBody,
  //                   mediaSnapshot?.uri ?? null
  //                 ).catch(() => { });
  //               },
  //             },
  //           ]
  //         );
  //       } else {
  //         bumpMessageVersion();
  //         Alert.alert('Message Not Sent', outcome.errorMessage || 'Unable to send message.');
  //       }
  //     }, 350);
  //   } finally {
  //     setSending(false);
  //   }
  // };

  const renderDrawerContact = useCallback(
    ({ item }: { item: DeviceContactEntry }) => {
      const isSelected = selectedAddresses.has(item.normalizedAddress);
      return (
        <Pressable
          onPress={() => toggleDrawerRecipient(item)}
          className="flex-row items-center gap-3 border-b border-border py-3 active:opacity-75">
          <View
            className={`h-10 w-10 items-center justify-center rounded-full border ${isSelected
              ? 'border-accent bg-accentMuted'
              : 'border-border bg-elevated'
              }`}>
            <AppText
              variant="caption"
              weight="700"
              colorRole={isSelected ? 'accent' : 'secondary'}>
              {getContactInitials(item.name)}
            </AppText>
          </View>

          <View className="flex-1">
            <AppText variant="body" weight="600" numberOfLines={1}>
              {item.name}
            </AppText>
            <AppText variant="caption" colorRole="secondary" numberOfLines={1}>
              {item.phoneNumber}
            </AppText>
          </View>

          <View
            className={`h-6 w-6 items-center justify-center rounded-full border ${isSelected
              ? 'border-accent bg-accent'
              : 'border-borderStrong bg-surface'
              }`}>
            {isSelected ? (
              <Check size={14} color={theme.colors.onPrimary} strokeWidth={2.5} />
            ) : null}
          </View>
        </Pressable>
      );
    },
    [selectedAddresses, toggleDrawerRecipient, theme.colors.onPrimary]
  );

  return (
    <SafeAreaView className="flex-1 bg-bg">
      {/* Header */}
      <View className="flex-row items-center gap-3 border-b border-border px-4 py-2.5">
        <Pressable
          onPress={navigateBackSafe}
          hitSlop={10}
          className="h-9 w-9 items-center justify-center rounded-full border border-border bg-surface active:opacity-75">
          <ArrowLeft size={18} color={theme.colors.text} />
        </Pressable>
        <AppText variant="subtitle" weight="700" className="flex-1">
          New Message
        </AppText>
        {recipients.length > 0 ? (
          <AppText variant="caption" colorRole="secondary" tabular>
            {recipients.length} selected
          </AppText>
        ) : null}
      </View>

      {/* Contact Search Box (Selected Chips Inside + Right-Side Multi-Select Drawer Button) */}
      <View className="border-b border-border px-4 py-2.5">
        <View className="min-h-[44px] flex-row items-center gap-2 rounded-2xl border border-border bg-surface py-1.5 pl-3 pr-1.5">
          <Search size={15} color={theme.colors.textMuted} />
          <View className="flex-1 flex-row flex-wrap items-center gap-1.5">
            {recipients.map((chip) => (
              <View
                key={chip.address}
                className="flex-row items-center gap-1 rounded-full border border-accent bg-accentMuted px-2.5 py-0.5">
                <AppText
                  variant="caption"
                  weight="600"
                  colorRole="accent"
                  style={{ fontSize: 12 }}
                  numberOfLines={1}>
                  {chip.label}
                </AppText>
                <Pressable onPress={() => removeRecipient(chip.address)} hitSlop={6}>
                  <X size={12} color={theme.colors.primary} />
                </Pressable>
              </View>
            ))}

            <TextInput
              value={query}
              onChangeText={handleQueryChange}
              placeholder={
                recipients.length > 0 ? 'Add more...' : 'To: name or phone number...'
              }
              placeholderTextColor={theme.colors.textMuted}
              returnKeyType="done"
              onSubmitEditing={() => {
                if (rawTypedDigits) addRecipient(rawTypedDigits);
              }}
              style={{
                minWidth: 100,
                flexGrow: 1,
                includeFontPadding: false,
                paddingVertical: 3,
              }}
              className="text-[14px] text-fg"
            />
          </View>

          {query ? (
            <Pressable onPress={() => handleQueryChange('')} hitSlop={8} className="p-1">
              <X size={14} color={theme.colors.textMuted} />
            </Pressable>
          ) : null}

          <Pressable
            onPress={handleOpenContactDrawer}
            hitSlop={6}
            accessibilityLabel="Choose multiple contacts"
            className={`h-[30px] flex-row items-center gap-1 rounded-full border px-2.5 active:opacity-75 ${drawerOpen
              ? 'border-accent bg-accentMuted'
              : 'border-border bg-elevated'
              }`}>
            <Users
              size={14}
              color={drawerOpen ? theme.colors.primary : theme.colors.textSecondary}
              strokeWidth={2}
            />
            <Plus
              size={11}
              color={drawerOpen ? theme.colors.primary : theme.colors.textSecondary}
              strokeWidth={2.4}
            />
          </Pressable>
        </View>
      </View>

      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={
          Platform.OS === 'android' && androidKeyboardHeight > 0
            ? { paddingBottom: androidKeyboardHeight }
            : undefined
        }>
        {contactsOpen ? (
          <FlatList
            data={filteredContacts}
            keyExtractor={(item) => item.id}
            keyboardShouldPersistTaps="handled"
            initialNumToRender={12}
            maxToRenderPerBatch={10}
            windowSize={7}
            contentContainerStyle={{ paddingBottom: 16, flexGrow: 1 }}
            ListHeaderComponent={
              <>
                {rawTypedDigits && !selectedAddresses.has(normalizeThreadAddress(rawTypedDigits)) ? (
                  <Pressable
                    onPress={() => addRecipient(rawTypedDigits)}
                    className="flex-row items-center gap-3 border-b border-border bg-surface px-4 py-3 active:opacity-75">
                    <View className="h-9 w-9 items-center justify-center rounded-full bg-accentMuted">
                      <Plus size={16} color={theme.colors.primary} />
                    </View>
                    <View className="flex-1">
                      <AppText variant="body" weight="600">
                        Add number: {normalizeThreadAddress(rawTypedDigits)}
                      </AppText>
                      <AppText variant="caption" colorRole="muted">
                        Tap to send SMS/MMS to this number
                      </AppText>
                    </View>
                  </Pressable>
                ) : null}

                {!permissionGranted ? (
                  <View className="m-4 gap-2.5 rounded-2xl border border-border bg-surface p-4">
                    <AppText variant="body" weight="600">
                      Contacts access not granted
                    </AppText>
                    <AppText variant="caption" colorRole="secondary">
                      Type any phone number above or allow Contacts to pick from your address book.
                    </AppText>
                    <Button
                      label="Allow Contacts Access"
                      variant="secondary"
                      onPress={requestAndLoad}
                      fullWidth
                    />
                  </View>
                ) : null}
              </>
            }
            ListEmptyComponent={
              permissionGranted && !rawTypedDigits ? (
                <View className="items-center justify-center px-8 py-12">
                  <AppText variant="body" colorRole="secondary" className="text-center">
                    No matching contacts found. Type a phone number above to message directly.
                  </AppText>
                </View>
              ) : undefined
            }
            renderItem={({ item }) => {
              const isSelected = selectedAddresses.has(item.normalizedAddress);
              return (
                <Pressable
                  onPress={() =>
                    isSelected
                      ? removeRecipient(item.normalizedAddress)
                      : addRecipient(item.normalizedAddress, item.name)
                  }
                  className="flex-row items-center gap-3 border-b border-border px-4 py-3 active:opacity-75">
                  <View
                    className={`h-10 w-10 items-center justify-center rounded-full border ${isSelected
                      ? 'border-accent bg-accentMuted'
                      : 'border-border bg-elevated'
                      }`}>
                    <AppText
                      variant="caption"
                      weight="700"
                      colorRole={isSelected ? 'accent' : 'secondary'}>
                      {getContactInitials(item.name)}
                    </AppText>
                  </View>

                  <View className="flex-1">
                    <AppText variant="body" weight="600">
                      {item.name}
                    </AppText>
                    <AppText variant="caption" colorRole="secondary">
                      {item.phoneNumber}
                    </AppText>
                  </View>

                  {isSelected ? (
                    <UserCheck size={18} color={theme.colors.primary} />
                  ) : null}
                </Pressable>
              );
            }}
          />
        ) : (
          <View className="flex-1 items-center justify-center px-8">
            <AppText variant="body" colorRole="secondary" className="text-center">
              {recipients.length > 0
                ? 'Compose your message below, or search / tap Contacts above to add more recipients.'
                : 'Type 2+ letters to search contacts, or tap the Contacts button in the search bar.'}
            </AppText>
          </View>
        )}

        <MessageComposer
          value={text}
          onChangeText={setText}
          attachedMedia={attachedMedia}
          onChangeMedia={setAttachedMedia}
          attachedContact={attachedContact}
          onChangeContact={setAttachedContact}
          contactDirectory={{ contacts, permissionGranted, requestAndLoad }}
          sending={sending}
          disabled={recipients.length === 0 && !rawTypedDigits}
          placeholder={
            recipients.length > 0 || rawTypedDigits
              ? 'Write your message...'
              : 'Select a recipient above first'
          }
          onSend={handleSend}
        />
      </KeyboardAvoidingView>

      {/* Multi-Select Contacts Drawer */}
      <Sheet
        visible={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="Select Contacts"
        subtitle={
          recipients.length > 0
            ? `${recipients.length} recipient${recipients.length === 1 ? '' : 's'} selected`
            : 'Tap contacts to select multiple recipients'
        }
        scrollable={false}>
        <View className="gap-3">
          <View className="h-10 flex-row items-center gap-2 rounded-xl border border-border bg-elevated px-3">
            <Search size={15} color={theme.colors.textMuted} />
            <TextInput
              value={drawerQuery}
              onChangeText={setDrawerQuery}
              placeholder="Search contacts by name or number..."
              placeholderTextColor={theme.colors.textMuted}
              style={{ includeFontPadding: false, paddingVertical: 0 }}
              className="flex-1 text-[14px] text-fg"
            />
            {drawerQuery ? (
              <Pressable onPress={() => setDrawerQuery('')} hitSlop={8}>
                <X size={14} color={theme.colors.textMuted} />
              </Pressable>
            ) : null}
          </View>

          {!permissionGranted ? (
            <View className="items-center gap-2.5 rounded-2xl border border-border bg-elevated p-4">
              <AppText variant="body" colorRole="secondary" className="text-center">
                Contacts access is needed to pick multiple recipients from your address book.
              </AppText>
              <Button label="Allow Contacts" onPress={requestAndLoad} fullWidth />
            </View>
          ) : (
            <FlatList
              data={drawerContacts}
              keyExtractor={(item) => item.id}
              renderItem={renderDrawerContact}
              keyboardShouldPersistTaps="handled"
              initialNumToRender={14}
              maxToRenderPerBatch={12}
              windowSize={6}
              style={{ maxHeight: 320 }}
              ListEmptyComponent={
                <View className="items-center py-8">
                  <AppText variant="body" colorRole="secondary">
                    No matching contacts found.
                  </AppText>
                </View>
              }
            />
          )}

          <View className="flex-row gap-2.5 pt-1">
            {recipients.length > 0 ? (
              <Button
                label="Clear"
                variant="secondary"
                onPress={() => setRecipients([])}
                className="flex-1"
              />
            ) : null}
            <Button
              label={recipients.length > 0 ? `Done (${recipients.length})` : 'Done'}
              onPress={() => setDrawerOpen(false)}
              className="flex-[2]"
            />
          </View>
        </View>
      </Sheet>
    </SafeAreaView>
  );
}
