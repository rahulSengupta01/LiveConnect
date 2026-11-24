export type MessageReceiptStatus =
    | "SENT"
    | "DELIVERED"
    | "READ";

export interface MessageReceipt {
    messageId: string;
    conversationId: string;
    recipientUsername: string;
    senderUsername: string;
    status: MessageReceiptStatus;
    deliveredAt: string | null;
    readAt: string | null;
}

export interface Message {
    id: string;
    conversationId: string;
    senderId: string;
    senderUsername: string;
    content: string;
    messageType: string;
    createdAt: string;
    updatedAt: string;

    // Receipt status for each recipient.
    receipts?: MessageReceipt[];
}

export interface MessagePage {
    content: Message[];
    totalElements: number;
    totalPages: number;
    number: number;
    size: number;
    first: boolean;
    last: boolean;
    empty: boolean;
}