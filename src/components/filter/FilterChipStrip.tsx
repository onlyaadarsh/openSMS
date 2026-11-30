import { BASE_FILTER_CHIPS, MessageFilterCategory } from "@/shared/constants";
import { Star } from "lucide-react-native";
import { memo, useMemo } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { AppText } from "../ui";

interface FilterChipStripProps {
    selectedFilter: MessageFilterCategory;
    favCount: number;
    primaryColor: string;
    secondaryColor: string;
    onSelect: (filter: MessageFilterCategory) => void;
}

export const FilterChipStrip = memo(function FilterChipStrip({
    selectedFilter,
    favCount,
    primaryColor,
    secondaryColor,
    onSelect,
}: FilterChipStripProps) {
    const chips = useMemo(
        () =>
            favCount > 0 || selectedFilter === MessageFilterCategory.FAV
                ? [...BASE_FILTER_CHIPS]
                : BASE_FILTER_CHIPS,
        [favCount, selectedFilter]
    );

    return (
        <View className="pb-2">
            <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}>
                {chips.map((chip) => {
                    const active = selectedFilter === chip.id;
                    return (
                        <Pressable
                            key={chip.id}
                            onPress={() => onSelect(chip.id)}
                            className={`flex-row items-center gap-1.5 rounded-full border px-3.5 py-1.5 active:opacity-75 ${active ? 'border-accent bg-accentMuted' : 'border-border bg-surface'
                                }`}>
                            {chip.id === 'fav' ? (
                                <Star
                                    size={12}
                                    color={active ? primaryColor : secondaryColor}
                                    fill={active ? primaryColor : 'transparent'}
                                />
                            ) : null}
                            <AppText
                                variant="caption"
                                weight="600"
                                colorRole={active ? 'accent' : 'secondary'}>
                                {chip.label}
                            </AppText>
                        </Pressable>
                    );
                })}
            </ScrollView>
        </View>
    );
});
