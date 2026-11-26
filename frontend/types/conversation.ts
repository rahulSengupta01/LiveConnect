export interface Conversation {
    conversationId: string;
    type: "DIRECT" | "GROUP";
    name: string;
    recipientUsername: string | null;
    profilePicture: string | null;
    lastMessage: string | null;
    lastMessageSender: string | null;
    lastMessageTime: string | null;
    updatedAt: string;
}