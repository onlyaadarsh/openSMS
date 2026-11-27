import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import {
  createBackupPayload,
  type ExportableTransaction,
  type FullBackupPayload,
  parseBackupPayload,
  transactionsToCsv,
} from './exportFormat';

export { createBackupPayload, parseBackupPayload, transactionsToCsv };
export type { ExportableTransaction, FullBackupPayload };

async function writeAndShareFile(
  filename: string,
  content: string,
  mimeType: string,
  dialogTitle: string
): Promise<string> {
  const file = new File(Paths.cache, filename);
  if (file.exists) {
    file.delete();
  }
  file.create({ intermediates: true, overwrite: true });
  await file.write(content);

  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(file.uri, {
      mimeType,
      dialogTitle,
    });
  }
  return file.uri;
}

export async function exportTransactionsCsv(rows: ExportableTransaction[]): Promise<string> {
  const stamp = new Date().toISOString().slice(0, 10);
  const csv = transactionsToCsv(rows);
  return writeAndShareFile(
    `opensms-transactions-${stamp}.csv`,
    csv,
    'text/csv',
    'Export Transactions CSV'
  );
}

export async function exportFullBackupJson(
  data: Omit<FullBackupPayload, 'version' | 'app' | 'exportedAt'>
): Promise<string> {
  const stamp = new Date().toISOString().slice(0, 10);
  const json = createBackupPayload(data);
  return writeAndShareFile(
    `opensms-backup-${stamp}.json`,
    json,
    'application/json',
    'Export Local Backup'
  );
}

export async function pickAndReadBackupFile(): Promise<FullBackupPayload | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'text/plain', '*/*'],
    copyToCacheDirectory: true,
    multiple: false,
  });

  if (result.canceled || !result.assets?.[0]) {
    return null;
  }

  const picked = result.assets[0];
  const file = new File(picked.uri);
  const text = await file.text();
  return parseBackupPayload(text);
}
