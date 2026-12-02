import { FavoriteMessageItem } from "@/db";
import { resolveContactDisplayName } from "@/services";
import { useTheme } from "@/theme";
import { formatFullDate } from "@/utils/date";
import { getContactInitials } from "@/utils/phone";
import { Star } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { AppText, Badge } from "../ui";

type Props = {
    item: FavoriteMessageItem;
    nameMap: Record<string, string>;
    onOpenThread: (address: string, name: string) => void;
    onUnfavMessage: (id: number) => void;
};

export const FavoriteMessageCard = ({
    item,
    nameMap,
    onOpenThread,
    onUnfavMessage,
}: Props) => {
    const { theme } = useTheme();

    const displayName = resolveContactDisplayName(item.threadAddress, nameMap);
    const initials = getContactInitials(displayName || item.sender);
    const timeLabel = formatFullDate(item.receivedAt);

    return (
        <Pressable
            onPress={() => onOpenThread(item.threadAddress, displayName)}
            className="border-b border-border px-4 py-3.5 active:opacity-75"
        >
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
                            onPress={() => onUnfavMessage(item.id)}
                            hitSlop={10}
                            accessibilityLabel="Remove from Fav"
                            className="p-1 active:opacity-70"
                        >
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
};