
"use client";

import {
    FormEvent,
    useCallback,
    useEffect,
    useRef,
    useState,
} from "react";

import { Client } from "@stomp/stompjs";

import { Conversation } from "@/types/conversation";
import {
    Message,
    MessageReceipt,
    MessageReceiptStatus,
} from "@/types/message";

import { getConversationMessages } from "@/services/messageService";

interface ChatWindowProps {
    conversation: Conversation | null;
    token: string;
    onStartAudioCall: (recipientUsername: string) => void;
    isCallLoading: boolean;
}

type ConnectionState =
    | "connecting"
    | "connected"
    | "disconnected";

const WS_URL = process.env.NEXT_PUBLIC_WS_URL;

function getUsernameFromToken(token: string): string | null {
    try {
        const payload = token.split(".")[1];

        if (!payload) return null;

        const base64 = payload
            .replace(/-/g, "+")
            .replace(/_/g, "/");

        const decoded = JSON.parse(atob(base64));

        return typeof decoded.sub === "string"
            ? decoded.sub
            : null;
    } catch (error) {
        console.error("Unable to decode JWT:", error);
        return null;
    }
}

// Receipt progression. A receipt must never move backwards.
const receiptRank: Record<MessageReceiptStatus, number> = {
    SENT: 0,
    DELIVERED: 1,
    READ: 2,
};

function mergeReceipts(
    current: MessageReceipt[] = [],
    incoming: MessageReceipt[] = []
): MessageReceipt[] {
    const receiptMap = new Map<string, MessageReceipt>();

    current.forEach((receipt) => {
        receiptMap.set(
            receipt.recipientUsername.toLowerCase(),
            receipt
        );
    });

    incoming.forEach((receipt) => {
        const key = receipt.recipientUsername.toLowerCase();
        const existing = receiptMap.get(key);

        if (
            !existing ||
            receiptRank[receipt.status] >= receiptRank[existing.status]
        ) {
            receiptMap.set(key, {
                ...existing,
                ...receipt,
            });
        }
    });

    return Array.from(receiptMap.values());
}

// Merge messages without losing newer receipt statuses.
function mergeMessages(
    current: Message[],
    incoming: Message[]
): Message[] {
    const messageMap = new Map<string, Message>();

    [...current, ...incoming].forEach((message) => {
        const existing = messageMap.get(message.id);

        if (!existing) {
            messageMap.set(message.id, {
                ...message,
                receipts: message.receipts ?? [],
            });
            return;
        }

        messageMap.set(message.id, {
            ...existing,
            ...message,
            receipts: mergeReceipts(
                existing.receipts ?? [],
                message.receipts ?? []
            ),
        });
    });

    return Array.from(messageMap.values()).sort(
        (a, b) =>
            new Date(a.createdAt).getTime() -
            new Date(b.createdAt).getTime()
    );
}

function mergeMessageStatus(
    messages: Message[],
    statusUpdate: MessageReceipt
): Message[] {
    return messages.map((message) => {
        if (message.id !== statusUpdate.messageId) {
            return message;
        }

        return {
            ...message,
            receipts: mergeReceipts(
                message.receipts ?? [],
                [statusUpdate]
            ),
        };
    });
}

// Determine the WhatsApp-style tick for the sender.
function getMessageTickStatus(
    receipts: MessageReceipt[] = []
): "SENT" | "DELIVERED" | "READ" | null {
    if (receipts.length === 0) {
        return null;
    }

    const allRead = receipts.every(
        (receipt) => receipt.status === "READ"
    );

    if (allRead) {
        return "READ";
    }

    const allDelivered = receipts.every(
        (receipt) =>
            receipt.status === "DELIVERED" ||
            receipt.status === "READ"
    );

    if (allDelivered) {
        return "DELIVERED";
    }

    return "SENT";
}

export default function ChatWindow({
    conversation,
    token,
    onStartAudioCall,
    isCallLoading,
}: ChatWindowProps) {
    const conversationId =
        conversation?.conversationId ?? null;

    const [messages, setMessages] = useState<Message[]>([]);
    const [messageText, setMessageText] = useState("");

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [sendError, setSendError] = useState<string | null>(null);

    const [connectionState, setConnectionState] =
        useState<ConnectionState>("disconnected");

    const clientRef = useRef<Client | null>(null);
    const bottomRef = useRef<HTMLDivElement | null>(null);

    const currentUsername = getUsernameFromToken(token);

    const recipientUsername =
        conversation?.recipientUsername ?? null;

    const canStartAudioCall =
        conversation?.type === "DIRECT" &&
        !!recipientUsername &&
        !!currentUsername &&
        recipientUsername.toLowerCase() !==
            currentUsername.toLowerCase();

    // Mark all incoming messages in the current conversation as READ.
    const markConversationAsRead = useCallback(() => {
        const client = clientRef.current;

        if (
            !client ||
            !client.connected ||
            !conversationId
        ) {
            return;
        }

        try {
            client.publish({
                destination: "/app/chat.read",
                body: JSON.stringify({
                    conversationId,
                }),
            });

            console.log(
                "READ acknowledgement sent for conversation:",
                conversationId
            );
        } catch (err) {
            console.error(
                "Failed to send READ acknowledgement:",
                err
            );
        }
    }, [conversationId]);

    useEffect(() => {
        if (conversationId === null || !token) {
            setMessages([]);
            setLoading(false);
            setConnectionState("disconnected");
            return;
        }

        const activeConversationId = conversationId;
        let cancelled = false;

        setMessages([]);
        setError(null);
        setSendError(null);

        setLoading(true);
        setConnectionState("connecting");

        const client = new Client({
            brokerURL: WS_URL || "ws://localhost:8080/ws",

            connectHeaders: {
                Authorization: `Bearer ${token}`,
            },

            reconnectDelay: 5000,
            heartbeatIncoming: 10000,
            heartbeatOutgoing: 10000,

            onConnect: () => {
                if (cancelled) return;

                setConnectionState("connected");

                console.log(
                    "Connected to conversation:",
                    activeConversationId
                );

                // Subscribe to messages in the active conversation.
                client.subscribe(
                    `/topic/conversation/${activeConversationId}`,
                    (frame) => {
                        try {
                            const incomingMessage: Message =
                                JSON.parse(frame.body);

                            if (
                                incomingMessage.conversationId !==
                                activeConversationId
                            ) {
                                return;
                            }

                            setMessages((previous) =>
                                mergeMessages(previous, [
                                    incomingMessage,
                                ])
                            );

                            const isIncomingMessage =
                                currentUsername !== null &&
                                incomingMessage.senderUsername.toLowerCase() !==
                                    currentUsername.toLowerCase();

                            if (isIncomingMessage) {
                                markConversationAsRead();
                            }
                        } catch (err) {
                            console.error(
                                "Failed to parse WebSocket message:",
                                err
                            );
                        }
                    }
                );

                // Subscribe to private receipt updates for messages
                // originally sent by the currently authenticated user.
                client.subscribe(
                    "/user/queue/message-status",
                    (frame) => {
                        try {
                            const statusUpdate: MessageReceipt =
                                JSON.parse(frame.body);

                            if (
                                statusUpdate.conversationId !==
                                activeConversationId
                            ) {
                                return;
                            }

                            if (
                                currentUsername &&
                                statusUpdate.senderUsername.toLowerCase() !==
                                    currentUsername.toLowerCase()
                            ) {
                                return;
                            }

                            setMessages((previous) =>
                                mergeMessageStatus(
                                    previous,
                                    statusUpdate
                                )
                            );

                            console.log(
                                "Message receipt updated:",
                                statusUpdate
                            );
                        } catch (err) {
                            console.error(
                                "Failed to parse message status:",
                                err
                            );
                        }
                    }
                );

                // Mark previously unread messages READ when
                // opening or reconnecting to this conversation.
                markConversationAsRead();
            },

            onStompError: (frame) => {
                console.error(
                    "STOMP error:",
                    frame.headers["message"],
                    frame.body
                );
            },

            onWebSocketClose: () => {
                if (!cancelled) {
                    setConnectionState("disconnected");
                }
            },

            onWebSocketError: (event) => {
                console.error(
                    "WebSocket error:",
                    event
                );
            },
        });

        clientRef.current = client;
        client.activate();

        // Load messages and their receipt statuses from PostgreSQL.
        async function loadHistory() {
            try {
                const response = await getConversationMessages(
                    token,
                    activeConversationId,
                    0,
                    50
                );

                if (cancelled) return;

                setMessages((previous) =>
                    mergeMessages(previous, response.content)
                );
            } catch (err) {
                if (cancelled) return;

                setError(
                    err instanceof Error
                        ? err.message
                        : "Unable to load previous messages."
                );
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        }

        loadHistory();

        return () => {
            cancelled = true;

            if (clientRef.current === client) {
                clientRef.current = null;
            }

            void client.deactivate();
        };
    }, [
        conversationId,
        token,
        currentUsername,
        markConversationAsRead,
    ]);

    // Scroll to the latest message.
    useEffect(() => {
        bottomRef.current?.scrollIntoView({
            behavior: "smooth",
        });
    }, [messages]);

    // Send a message.
    function handleSendMessage(
        event: FormEvent<HTMLFormElement>
    ) {
        event.preventDefault();

        const content = messageText.trim();

        if (!content || !conversationId) return;

        const client = clientRef.current;

        if (!client || !client.connected) {
            setSendError(
                "Not connected to chat. Please wait for reconnection."
            );
            return;
        }

        try {
            client.publish({
                destination: "/app/chat.send",
                body: JSON.stringify({
                    conversationId,
                    content,
                    messageType: "TEXT",
                }),
            });

            setMessageText("");
            setSendError(null);
        } catch (err) {
            console.error("Message sending failed:", err);

            setSendError(
                "Unable to send message. Please try again."
            );
        }
    }

    function formatMessageTime(value: string) {
        return new Date(value).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
        });
    }

    if (!conversation) {
        return (
            <div className="flex h-full items-center justify-center bg-gray-50">
                <div className="text-center">
                    <h2 className="text-2xl font-semibold text-gray-700">
                        Welcome to LiveConnect
                    </h2>

                    <p className="mt-2 text-gray-500">
                        Select a conversation to start chatting.
                    </p>
                </div>
            </div>
        );
    }

    return (
        <section className="flex h-full min-w-0 flex-1 flex-col bg-gray-50">

            {/* Header */}
            <header className="flex items-center justify-between border-b border-gray-200 bg-white px-6 py-4">
                <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-full bg-blue-100 font-semibold text-blue-700">
                        {conversation.profilePicture ? (
                            <img
                                src={conversation.profilePicture}
                                alt={conversation.name}
                                className="h-full w-full object-cover"
                            />
                        ) : (
                            conversation.name?.charAt(0).toUpperCase() || "?"
                        )}
                    </div>

                    <div>
                        <h2 className="font-semibold text-gray-900">
                            {conversation.name}
                        </h2>

                        <p className="text-xs text-gray-500">
                            {conversation.type}
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-4">

                    {/* Audio call button — only for valid direct conversations */}
                    {canStartAudioCall && (
                        <button
                            type="button"
                            onClick={() => {
                                if (
                                    !isCallLoading &&
                                    recipientUsername
                                ) {
                                    onStartAudioCall(recipientUsername);
                                }
                            }}
                            disabled={isCallLoading}
                            title={
                                isCallLoading
                                    ? "Starting call..."
                                    : "Start audio call"
                            }
                            aria-label={
                                isCallLoading
                                    ? "Starting audio call"
                                    : "Start audio call"
                            }
                            className="flex h-10 w-10 items-center justify-center rounded-full bg-green-100 text-green-700 transition hover:bg-green-200 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                            {isCallLoading ? (
                                <svg
                                    className="h-5 w-5 animate-spin"
                                    xmlns="http://www.w3.org/2000/svg"
                                    fill="none"
                                    viewBox="0 0 24 24"
                                >
                                    <circle
                                        className="opacity-25"
                                        cx="12"
                                        cy="12"
                                        r="10"
                                        stroke="currentColor"
                                        strokeWidth="4"
                                    />
                                    <path
                                        className="opacity-75"
                                        fill="currentColor"
                                        d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
                                    />
                                </svg>
                            ) : (
                                <svg
                                    xmlns="http://www.w3.org/2000/svg"
                                    fill="none"
                                    viewBox="0 0 24 24"
                                    strokeWidth={1.8}
                                    stroke="currentColor"
                                    className="h-5 w-5"
                                >
                                    <path
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                        d="M2.25 6.75c0 8.284 6.716 15 15 15h2.25a2.25 2.25 0 002.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106a1.125 1.125 0 00-1.173.417l-.97 1.293a1.125 1.125 0 01-1.21.38 12.035 12.035 0 01-7.21-7.21 1.125 1.125 0 01.38-1.21l1.293-.97a1.125 1.125 0 00.417-1.173L7.896 3.035a1.125 1.125 0 00-1.091-.852H5.25A2.25 2.25 0 003 4.433v2.317z"
                                    />
                                </svg>
                            )}
                        </button>
                    )}

                    {/* Existing connection status */}
                    <div className="flex items-center gap-2 text-xs">
                        <span
                            className={`h-2 w-2 rounded-full ${
                                connectionState === "connected"
                                    ? "bg-green-500"
                                    : connectionState === "connecting"
                                      ? "bg-yellow-500"
                                      : "bg-red-500"
                            }`}
                        />

                        <span className="text-gray-500">
                            {connectionState === "connected"
                                ? "Connected"
                                : connectionState === "connecting"
                                  ? "Connecting..."
                                  : "Disconnected"}
                        </span>
                    </div>
                </div>
            </header>

            {/* Messages */}
            <div className="flex-1 space-y-4 overflow-y-auto p-6">

                {loading && (
                    <p className="text-center text-sm text-gray-500">
                        Loading previous messages...
                    </p>
                )}

                {error && (
                    <p className="text-center text-sm text-red-500">
                        {error}
                    </p>
                )}

                {!loading && !error && messages.length === 0 && (
                    <div className="flex h-full items-center justify-center">
                        <p className="text-sm text-gray-500">
                            No previous messages. Start a conversation!
                        </p>
                    </div>
                )}

                {messages.map((message) => {
                    const isMine =
                        currentUsername !== null &&
                        message.senderUsername.toLowerCase() ===
                            currentUsername.toLowerCase();

                    const tickStatus = isMine
                        ? getMessageTickStatus(message.receipts)
                        : null;

                    return (
                        <div
                            key={message.id}
                            className={`flex ${
                                isMine
                                    ? "justify-end"
                                    : "justify-start"
                            }`}
                        >
                            <div
                                className={`max-w-[75%] rounded-2xl px-4 py-3 shadow-sm ${
                                    isMine
                                        ? "rounded-br-sm bg-blue-600 text-white"
                                        : "rounded-bl-sm border border-gray-200 bg-white text-gray-900"
                                }`}
                            >
                                {!isMine && (
                                    <p className="mb-1 text-xs font-semibold text-blue-600">
                                        {message.senderUsername}
                                    </p>
                                )}

                                <p className="break-words text-sm">
                                    {message.content}
                                </p>

                                <div className="mt-1 flex items-center justify-end gap-1">
                                    <span
                                        className={`text-[10px] ${
                                            isMine
                                                ? "text-blue-100"
                                                : "text-gray-400"
                                        }`}
                                    >
                                        {formatMessageTime(message.createdAt)}
                                    </span>

                                    {isMine && tickStatus && (
                                        <span
                                            title={
                                                tickStatus === "READ"
                                                    ? "Read"
                                                    : tickStatus === "DELIVERED"
                                                      ? "Delivered"
                                                      : "Sent"
                                            }
                                            aria-label={
                                                tickStatus === "READ"
                                                    ? "Read"
                                                    : tickStatus === "DELIVERED"
                                                      ? "Delivered"
                                                      : "Sent"
                                            }
                                            className={`text-sm font-bold leading-none ${
                                                tickStatus === "READ"
                                                    ? "text-sky-300"
                                                    : "text-blue-100"
                                            }`}
                                        >
                                            {tickStatus === "SENT"
                                                ? "✓"
                                                : "✓✓"}
                                        </span>
                                    )}
                                </div>
                            </div>
                        </div>
                    );
                })}

                <div ref={bottomRef} />
            </div>

            {/* Message composer */}
            <form
                onSubmit={handleSendMessage}
                className="border-t border-gray-200 bg-white p-4"
            >
                {sendError && (
                    <p className="mb-2 text-xs text-red-500">
                        {sendError}
                    </p>
                )}

                <div className="flex items-center gap-3">
                    <input
                        type="text"
                        value={messageText}
                        onChange={(event) =>
                            setMessageText(event.target.value)
                        }
                        placeholder="Type a message..."
                        className="flex-1 rounded-full border border-gray-200 bg-gray-50 px-5 py-3 text-sm text-gray-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    />

                    <button
                        type="submit"
                        disabled={
                            !messageText.trim() ||
                            connectionState !== "connected"
                        }
                        className="rounded-full bg-blue-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                        Send
                    </button>
                </div>
            </form>
        </section>
    );
}
