import {
  Contact,
  ContactField,
  ContactsSortOrder,
  getPermissionsAsync,
  requestPermissionsAsync,
} from 'expo-contacts';
import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { normalizeThreadAddress } from '@/utils/phone';

import { ensureDefaultSmsPromptResolved } from './ingestionService';

export interface DeviceContactEntry {
  id: string;
  name: string;
  phoneNumber: string;
  normalizedAddress: string;
}

export interface ContactDirectoryResult {
  contacts: DeviceContactEntry[];
  nameMap: Record<string, string>;
}

let cachedEntries: DeviceContactEntry[] | null = null;
let cachedMap: Record<string, string> = {};
let cachedPermissionGranted: boolean | null = null;
let inFlightLoad: Promise<ContactDirectoryResult> | null = null;
let loadSequence = 0;

export async function hasContactsPermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    const res = await getPermissionsAsync();
    cachedPermissionGranted = res.granted;
    return res.granted;
  } catch {
    return false;
  }
}

export async function requestContactsPermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    if (Platform.OS === 'android') {
      await ensureDefaultSmsPromptResolved();
    }
    const res = await requestPermissionsAsync();
    cachedPermissionGranted = res.granted;
    return res.granted;
  } catch {
    return false;
  }
}

export async function loadDeviceContacts(forceRefresh = false): Promise<ContactDirectoryResult> {
  if (Platform.OS === 'web') {
    return { contacts: [], nameMap: {} };
  }
  if (cachedEntries && !forceRefresh) {
    return { contacts: cachedEntries, nameMap: cachedMap };
  }
  if (inFlightLoad && !forceRefresh) {
    return inFlightLoad;
  }

  const seq = ++loadSequence;
  inFlightLoad = (async (): Promise<ContactDirectoryResult> => {
    try {
      const granted = await hasContactsPermission();
      if (!granted) {
        return { contacts: [], nameMap: {} };
      }

      const rawContacts = await Contact.getAllDetails(
        [
          ContactField.FULL_NAME,
          ContactField.GIVEN_NAME,
          ContactField.FAMILY_NAME,
          ContactField.PHONES,
        ],
        { sortOrder: ContactsSortOrder.GivenName }
      );

      const entries: DeviceContactEntry[] = [];
      const nameMap: Record<string, string> = {};

      for (const contact of rawContacts) {
        const displayName =
          contact.fullName?.trim() ||
          [contact.givenName, contact.familyName].filter(Boolean).join(' ').trim();
        const phones = contact.phones ?? [];
        if (!displayName || phones.length === 0) continue;

        const seenNorm = new Set<string>();
        for (let i = 0; i < phones.length; i++) {
          const rawPhone = phones[i]?.number?.trim();
          if (!rawPhone) continue;
          const normalizedAddress = normalizeThreadAddress(rawPhone);
          if (seenNorm.has(normalizedAddress)) continue;
          seenNorm.add(normalizedAddress);

          if (!nameMap[normalizedAddress]) {
            nameMap[normalizedAddress] = displayName;
          }
          if (!nameMap[rawPhone]) {
            nameMap[rawPhone] = displayName;
          }

          entries.push({
            id: `${contact.id ?? displayName}_${i}`,
            name: displayName,
            phoneNumber: rawPhone,
            normalizedAddress,
          });
        }
      }

      cachedEntries = entries;
      cachedMap = nameMap;
      return { contacts: entries, nameMap };
    } catch {
      return { contacts: cachedEntries ?? [], nameMap: cachedMap };
    } finally {
      if (loadSequence === seq) {
        inFlightLoad = null;
      }
    }
  })();

  return inFlightLoad;
}

export function resolveContactDisplayName(
  address: string,
  nameMap: Record<string, string>
): string {
  const norm = normalizeThreadAddress(address);
  return nameMap[norm] ?? nameMap[address.trim()] ?? address.trim();
}

export function useContactDirectory(enabled = true) {
  const [contacts, setContacts] = useState<DeviceContactEntry[]>(() => cachedEntries ?? []);
  const [nameMap, setNameMap] = useState<Record<string, string>>(() => cachedMap);
  const [permissionGranted, setPermissionGranted] = useState(
    () => cachedPermissionGranted ?? false
  );

  const refresh = useCallback(async (force = false) => {
    if (!force && cachedPermissionGranted === true && cachedEntries !== null) {
      setPermissionGranted((prev) => (prev ? prev : true));
      setContacts((prev) => (prev === cachedEntries ? prev : cachedEntries!));
      setNameMap((prev) => (prev === cachedMap ? prev : cachedMap));
      return;
    }

    const granted = await hasContactsPermission();
    setPermissionGranted((prev) => (prev === granted ? prev : granted));
    if (!granted) return;

    const loaded = await loadDeviceContacts(force);
    setContacts((prev) => (prev === loaded.contacts ? prev : loaded.contacts));
    setNameMap((prev) => (prev === loaded.nameMap ? prev : loaded.nameMap));
  }, []);

  const requestAndLoad = useCallback(async () => {
    const granted = await requestContactsPermission();
    setPermissionGranted((prev) => (prev === granted ? prev : granted));
    if (granted) {
      const loaded = await loadDeviceContacts(true);
      setContacts((prev) => (prev === loaded.contacts ? prev : loaded.contacts));
      setNameMap((prev) => (prev === loaded.nameMap ? prev : loaded.nameMap));
    }
    return granted;
  }, []);

  useEffect(() => {
    if (!enabled) return;
    refresh();
  }, [enabled, refresh]);

  return {
    contacts,
    nameMap,
    permissionGranted,
    refresh,
    requestAndLoad,
  };
}
