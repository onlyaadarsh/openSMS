
import { RawMessageRow } from '@/db';
import { formatFullDate } from '@/utils/date';
import { memo } from 'react';
import { View } from 'react-native';
import { AppText, Sheet } from '../ui';

interface MessageDetailsSheetInterface {
    detailsRow: RawMessageRow | null;
    setDetailsRow: (detailsRow: RawMessageRow | null) => void;
    displayName: string;
}

export const MessageDetailsSheet = memo(function MessageDetailsSheet({ detailsRow, displayName, setDetailsRow }: MessageDetailsSheetInterface) {

    return (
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
    )
});

