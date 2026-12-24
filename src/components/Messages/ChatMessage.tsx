import { ChatThreadMessageItem } from "@/db";
import { TIME_META_TEXT_STYLE } from "@/shared/constants";
import { useTheme } from "@/theme";
import { splitMessageLinks } from "@/utils/messageLinks";
import { Check, Copy, Star } from "lucide-react-native";
import { memo } from "react";
import { Alert, Image, Linking, Pressable, Text, View } from "react-native";
import { AppText } from "../ui";

interface ChatMessageBubbleProps {
    item: ChatThreadMessageItem;
    isCopied: boolean;
    selectMode: boolean;
    isSelected: boolean;
    showDeliveryStatus: boolean;
    simLabel?: string | null;
    primaryColor: string;
    positiveColor: string;
    onPrimaryColor: string;
    onCopyOtp: (id: number, code: string) => void;
    onToggleSelect: (id: number) => void;
    onLongPressMessage: (item: ChatThreadMessageItem) => void;
}

export const ChatMessageBubble = memo(function ChatMessageBubble({
    item,
    isCopied,
    selectMode,
    isSelected,
    showDeliveryStatus,
    simLabel,
    primaryColor,
    positiveColor,
    onPrimaryColor,
    onCopyOtp,
    onToggleSelect,
    onLongPressMessage,
}: ChatMessageBubbleProps) {
    const { theme } = useTheme();
    const isOutbound = item.direction === 'outbound';
    const isFailed = item.deliveryStatus === 'failed';
    const isSending = item.deliveryStatus === 'sending';
    const isDelivered = item.deliveryStatus === 'delivered';
    const messageSegments = item.body ? splitMessageLinks(item.body) : [];
    const linkColor =
        isOutbound && !isFailed
            ? theme.isDark
                ? '#173E8A'
                : '#BFDBFE'
            : theme.isDark
                ? '#60A5FA'
                : '#2563EB';

    const openMessageLink = (url: string) => {
        Linking.openURL(url).catch((error: unknown) => {
            console.error('[ChatMessage] Failed to open message link', error);
            Alert.alert(
                'Unable to open link',
                'Check that you have a browser installed and try again.'
            );
        });
    };

    return (
        <Pressable
            onPress={selectMode ? () => onToggleSelect(item.id) : undefined}
            onLongPress={() => onLongPressMessage(item)}
            delayLongPress={250}
            className={`mb-2.5 flex-row items-center px-4 ${isSelected ? 'bg-accentMuted/35 py-1' : ''
                }`}>
            {selectMode ? (
                <View
                    className={`mr-2.5 h-5 w-5 items-center justify-center rounded-full border ${isSelected ? 'border-accent bg-accent' : 'border-borderStrong bg-surface'
                        }`}>
                    {isSelected ? <Check size={12} color={onPrimaryColor} strokeWidth={2.5} /> : null}
                </View>
            ) : null}

            <View className={`flex-1 ${isOutbound ? 'items-end' : 'items-start'}`}>
                <View
                    className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 ${isOutbound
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
                            {messageSegments.map((segment, index) => {
                                const href = segment.href;
                                return (
                                    <Text
                                        key={`message-segment-${index}`}
                                        onPress={
                                            href && !selectMode
                                                ? () => openMessageLink(href)
                                                : undefined
                                        }
                                        accessibilityRole={href && !selectMode ? 'link' : undefined}
                                        suppressHighlighting
                                        style={
                                            href && !selectMode
                                                ? {
                                                    color: linkColor,
                                                    fontWeight: '600',
                                                    textDecorationLine: 'underline',
                                                }
                                                : undefined
                                        }>
                                        {segment.text}
                                    </Text>
                                );
                            })}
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
                    {simLabel ? (
                        <AppText variant="caption" colorRole="muted" style={TIME_META_TEXT_STYLE}>
                            · {simLabel}
                        </AppText>
                    ) : null}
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