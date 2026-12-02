import { SettingsMenuItem } from "@/app/(tabs)/settings";
import * as Haptics from 'expo-haptics';
import { router } from "expo-router";
import { ChevronRight } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { AppText, Badge, Card } from "../ui";


export function SettingsSectionList({
    label,
    items,
    themeColors,
}: {
    label: string;
    items: SettingsMenuItem[];
    themeColors: {
        primary: string;
        warning: string;
        positive: string;
        textMuted: string;
    };
}) {
    return (
        <View className="gap-2.5">
            <AppText variant="label" colorRole="secondary" className="px-1.5 tracking-wider">
                {label}
            </AppText>
            <Card padding="none">
                {items.map((item, idx) => {
                    const Icon = item.Icon;
                    const iconColor =
                        item.tone === 'warning'
                            ? themeColors.warning
                            : item.tone === 'positive'
                                ? themeColors.positive
                                : themeColors.primary;
                    const iconBgClass =
                        item.tone === 'warning'
                            ? 'bg-warningMuted'
                            : item.tone === 'positive'
                                ? 'bg-positiveMuted'
                                : 'bg-accentMuted';

                    return (
                        <Pressable
                            key={item.route}
                            onPress={() => {
                                Haptics.selectionAsync().catch(() => { });
                                router.push(item.route);
                            }}
                            className={`flex-row items-center gap-3.5 px-4 py-4 active:opacity-75 ${idx < items.length - 1 ? 'border-b border-border' : ''
                                }`}>
                            <View className={`h-10 w-10 items-center justify-center rounded-xl ${iconBgClass}`}>
                                <Icon size={18} color={iconColor} strokeWidth={1.9} />
                            </View>

                            <View className="flex-1">
                                <View className="flex-row items-center gap-2">
                                    <AppText variant="body" weight="600">
                                        {item.title}
                                    </AppText>
                                    {item.badgeLabel ? (
                                        <Badge label={item.badgeLabel} tone={item.badgeTone ?? 'neutral'} />
                                    ) : null}
                                </View>
                                <AppText variant="caption" colorRole="secondary" className="mt-1">
                                    {item.subtitle}
                                </AppText>
                            </View>

                            <ChevronRight size={17} color={themeColors.textMuted} />
                        </Pressable>
                    );
                })}
            </Card>
        </View>
    );
}