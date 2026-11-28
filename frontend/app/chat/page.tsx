
"use client";

import {
    useCallback,
    useEffect,
    useRef,
    useState,
} from "react";

import { useRouter } from "next/navigation";
import { Client } from "@stomp/stompjs";

import { useAuth } from "@/contexts/AuthContext";
import { getMyConversations } from "@/services/conversationService";

import ChatSidebar from "@/components/chat/ChatSidebar";
import ChatWindow from "@/components/chat/ChatWindow";

import { Conversation } from "@/types/conversation";
import { Message } from "@/types/message";

import {
    CallNotification,
    CallResponse,
} from "@/types/call";

import {
    initiateCall,
    acceptCall,
    rejectCall,
    cancelCall,
    endCall,
} from "@/services/callService";

import { useWebRTCAudioCall } from "@/hooks/useWebRTCAudioCall";

const WS_URL = process.env.NEXT_PUBLIC_WS_URL;

// Extract authenticated username from JWT.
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

export default function ChatPage() {

    const router = useRouter();

    const {
        token,
        isAuthenticated,
        loading: authLoading,
        logout,
    } = useAuth();

    // -----------------------------------------
    // Conversation state
    // -----------------------------------------

    const [conversations, setConversations] =
        useState<Conversation[]>([]);

    const [selectedConversation, setSelectedConversation] =
        useState<Conversation | null>(null);

    const [loading, setLoading] = useState(true);

    const [error, setError] =
        useState<string | null>(null);

    // -----------------------------------------
    // Call state
    // -----------------------------------------

    const [incomingCall, setIncomingCall] =
        useState<CallNotification | null>(null);

    const [activeCall, setActiveCall] =
        useState<CallResponse | null>(null);

    const [callMessage, setCallMessage] =
        useState<string | null>(null);

    const [callLoading, setCallLoading] =
        useState(false);

    // -----------------------------------------
    // WebRTC audio hook
    // -----------------------------------------

    const {
        callState,
        remoteStream,
        isMuted,
        error: webRTCError,
        startOutgoingAudio,
        prepareIncomingAudio,
        toggleMute,
        cleanup,
    } = useWebRTCAudioCall(token);

    const remoteAudioRef =
        useRef<HTMLAudioElement | null>(null);

    // Prevent duplicate delivery acknowledgements.
    const acknowledgedMessagesRef =
        useRef<Set<string>>(new Set());

    const currentUsername = token
        ? getUsernameFromToken(token)
        : null;

    // -----------------------------------------
    // Attach remote WebRTC audio stream
    // -----------------------------------------

    useEffect(() => {

        const audioElement = remoteAudioRef.current;

        if (!audioElement) return;

        audioElement.srcObject = remoteStream ?? null;

        if (remoteStream) {
            audioElement.play().catch((err) => {
                console.error(
                    "Remote audio playback failed:",
                    err
                );
            });
        }

        return () => {
            audioElement.srcObject = null;
        };

    }, [remoteStream]);

    // -----------------------------------------
    // Authentication redirect
    // -----------------------------------------

    useEffect(() => {

        if (!authLoading && !isAuthenticated) {
            router.replace("/login");
        }

    }, [authLoading, isAuthenticated, router]);

    // -----------------------------------------
    // Load conversations
    // -----------------------------------------

    useEffect(() => {

        if (authLoading || !isAuthenticated || !token) {
            return;
        }

        const activeToken = token;

        let cancelled = false;

        async function fetchConversations() {

            try {

                setLoading(true);
                setError(null);

                const data = await getMyConversations(
                    activeToken
                );

                if (cancelled) return;

                setConversations(data);

                setSelectedConversation(
                    data.length > 0 ? data[0] : null
                );

            } catch (err) {

                if (cancelled) return;

                setError(
                    err instanceof Error
                        ? err.message
                        : "Failed to load conversations."
                );

            } finally {

                if (!cancelled) {
                    setLoading(false);
                }
            }
        }

        fetchConversations();

        return () => {
            cancelled = true;
        };

    }, [authLoading, isAuthenticated, token]);

    // -----------------------------------------
    // Update conversation sidebar
    // -----------------------------------------

    const handleConversationUpdate = useCallback(
        (message: Message) => {

            setConversations((previous) => {

                const updated = previous.map(
                    (conversation) => {

                        if (
                            conversation.conversationId !==
                            message.conversationId
                        ) {
                            return conversation;
                        }

                        return {
                            ...conversation,
                            lastMessage: message.content,
                            lastMessageSender:
                                message.senderUsername,
                            lastMessageTime: message.createdAt,
                            updatedAt: message.createdAt,
                        };
                    }
                );

                return updated.sort((a, b) => {

                    const timeA = new Date(
                        a.lastMessageTime || a.updatedAt
                    ).getTime();

                    const timeB = new Date(
                        b.lastMessageTime || b.updatedAt
                    ).getTime();

                    return timeB - timeA;
                });
            });

            setSelectedConversation((current) => {

                if (
                    !current ||
                    current.conversationId !==
                    message.conversationId
                ) {
                    return current;
                }

                return {
                    ...current,
                    lastMessage: message.content,
                    lastMessageSender:
                        message.senderUsername,
                    lastMessageTime: message.createdAt,
                    updatedAt: message.createdAt,
                };
            });

        },
        []
    );

    // -----------------------------------------
    // Start audio call
    // -----------------------------------------

    const handleStartAudioCall = useCallback(
        async (recipientUsername: string) => {

            if (!token || callLoading || activeCall) return;

            try {

                setCallLoading(true);
                setCallMessage(null);

                const response: CallResponse =
                    await initiateCall(token, {
                        recipientUsername,
                        callType: "AUDIO",
                    });

                console.log(
                    "[CALL INITIATED]",
                    response
                );

                if (response.status === "MISSED") {

                    setCallMessage(
                        `${recipientUsername} is offline. Your call has been recorded as missed.`
                    );

                    return;
                }

                if (response.status === "RINGING") {

                    setActiveCall(response);

                    setCallMessage(
                        `Calling ${recipientUsername}...`
                    );

                    return;
                }

                setCallMessage(
                    `Call status: ${response.status}`
                );

            } catch (err) {

                console.error(
                    "Unable to initiate call:",
                    err
                );

                setCallMessage(
                    err instanceof Error
                        ? err.message
                        : "Unable to start the call."
                );

            } finally {

                setCallLoading(false);
            }

        },
        [token, callLoading, activeCall]
    );

    // -----------------------------------------
    // Accept incoming call
    // -----------------------------------------

    const handleAcceptCall = useCallback(
        async () => {

            if (!token || !incomingCall || activeCall) return;

            const call = incomingCall.call;

            if (!call || !call.callId) {

                console.error(
                    "Cannot accept call: callId missing",
                    incomingCall
                );

                setCallMessage(
                    "Unable to accept call: invalid call information."
                );

                return;
            }

            const callId = call.callId;

            console.log(
                "[ACCEPT CALL]",
                callId
            );

            try {

                setCallLoading(true);

                // IMPORTANT:
                // Prepare microphone and peer connection BEFORE
                // notifying the backend that the call is accepted.
                await prepareIncomingAudio(callId);

                const response: CallResponse =
                    await acceptCall(token, callId);

                console.log(
                    "[CALL ACCEPTED]",
                    response
                );

                setActiveCall(response);

                setCallMessage(
                    `Connecting to ${response.callerUsername}...`
                );

                setIncomingCall(null);

            } catch (err) {

                console.error(
                    "Failed to accept call:",
                    err
                );

                cleanup();

                setCallMessage(
                    err instanceof Error
                        ? err.message
                        : "Unable to accept the call."
                );

            } finally {

                setCallLoading(false);
            }

        },
        [
            token,
            incomingCall,
            activeCall,
            prepareIncomingAudio,
            cleanup,
        ]
    );

    // -----------------------------------------
    // Reject incoming call
    // -----------------------------------------

    const handleRejectCall = useCallback(
        async () => {

            if (!token || !incomingCall) return;

            const call = incomingCall.call;

            if (!call || !call.callId) {

                console.error(
                    "Cannot reject call: callId missing",
                    incomingCall
                );

                setCallMessage(
                    "Unable to reject call: invalid call information."
                );

                return;
            }

            const callId = call.callId;

            console.log(
                "[REJECT CALL]",
                callId
            );

            try {

                setCallLoading(true);

                const response: CallResponse =
                    await rejectCall(token, callId);

                console.log(
                    "[CALL REJECTED]",
                    response
                );

                setCallMessage(
                    "You rejected the incoming call."
                );

                setIncomingCall(null);

                cleanup();

            } catch (err) {

                console.error(
                    "Failed to reject call:",
                    err
                );

                setCallMessage(
                    err instanceof Error
                        ? err.message
                        : "Unable to reject the call."
                );

            } finally {

                setCallLoading(false);
            }

        },
        [token, incomingCall, cleanup]
    );

    // -----------------------------------------
    // End or cancel active call
    // -----------------------------------------

    const handleEndCall = useCallback(
        async () => {

            if (!token || !activeCall) return;

            try {

                setCallLoading(true);

                if (activeCall.status === "RINGING") {

                    await cancelCall(
                        token,
                        activeCall.callId
                    );

                } else if (activeCall.status === "ACCEPTED") {

                    await endCall(
                        token,
                        activeCall.callId
                    );
                }

                console.log("[CALL ENDED BY CURRENT USER]");

                setCallMessage("Call ended.");

                setActiveCall(null);
                setIncomingCall(null);

                cleanup();

            } catch (err) {

                console.error(
                    "Unable to end call:",
                    err
                );

                setCallMessage(
                    err instanceof Error
                        ? err.message
                        : "Unable to end the call."
                );

            } finally {

                setCallLoading(false);
            }

        },
        [token, activeCall, cleanup]
    );

    // -----------------------------------------
    // Personal WebSocket connection
    // -----------------------------------------

    useEffect(() => {

        if (!token || !isAuthenticated) return;

        let cancelled = false;

        const client = new Client({

            brokerURL:
                WS_URL || "ws://localhost:8080/ws",

            connectHeaders: {
                Authorization: `Bearer ${token}`,
            },

            reconnectDelay: 5000,

            heartbeatIncoming: 10000,
            heartbeatOutgoing: 10000,

            onConnect: () => {

                if (cancelled) return;

                console.log(
                    "Connected to personal WebSocket"
                );

                console.log(
                    "Authenticated username:",
                    currentUsername
                );

                // -----------------------------------------
                // 1. Conversation updates and delivery ACKs
                // -----------------------------------------

                client.subscribe(
                    "/user/queue/conversation-updates",
                    (frame) => {

                        try {

                            const message: Message =
                                JSON.parse(frame.body);

                            console.log(
                                "Personal conversation update:",
                                message
                            );

                            const isIncomingMessage =
                                currentUsername !== null &&
                                message.senderUsername.toLowerCase() !==
                                currentUsername.toLowerCase();

                            // Acknowledge only incoming messages.
                            if (
                                isIncomingMessage &&
                                !acknowledgedMessagesRef.current.has(
                                    message.id
                                )
                            ) {

                                client.publish({

                                    destination:
                                        "/app/chat.delivered",

                                    body: JSON.stringify({
                                        messageId: message.id,
                                    }),

                                });

                                acknowledgedMessagesRef.current.add(
                                    message.id
                                );

                                console.log(
                                    "DELIVERED acknowledgement sent:",
                                    message.id
                                );
                            }

                            handleConversationUpdate(message);

                        } catch (err) {

                            console.error(
                                "Invalid conversation update:",
                                err
                            );
                        }
                    }
                );

                // -----------------------------------------
                // 2. Incoming call notifications
                // -----------------------------------------

                client.subscribe(
                    "/user/queue/call-events",
                    (frame) => {

                        try {

                            const notification: CallNotification =
                                JSON.parse(frame.body);

                            console.log(
                                "[CALL EVENT RECEIVED]",
                                JSON.stringify(
                                    notification,
                                    null,
                                    2
                                )
                            );

                            const call = notification.call;

                            if (
                                !call ||
                                !call.callId
                            ) {

                                console.error(
                                    "Invalid call notification: callId missing",
                                    notification
                                );

                                return;
                            }

                            switch (notification.event) {

                                case "INCOMING_CALL":

                                    console.log(
                                        "Incoming call ID:",
                                        call.callId
                                    );

                                    setIncomingCall(notification);

                                    setCallMessage(
                                        `Incoming call from ${call.callerUsername}`
                                    );

                                    break;

                                case "CALL_ACCEPTED": {

                                    setActiveCall(call);

                                    setCallMessage(
                                        `${call.recipientUsername} accepted your call. Connecting...`
                                    );

                                    // Only the caller creates the OFFER.
                                    if (
                                        currentUsername &&
                                        call.callerUsername.toLowerCase() ===
                                        currentUsername.toLowerCase()
                                    ) {

                                        void startOutgoingAudio(
                                            call.callId
                                        ).catch((err) => {

                                            console.error(
                                                "Unable to start WebRTC audio:",
                                                err
                                            );

                                            setCallMessage(
                                                err instanceof Error
                                                    ? err.message
                                                    : "Unable to establish the audio connection."
                                            );
                                        });
                                    }

                                    break;
                                }

                                case "CALL_REJECTED":

                                    setCallMessage(
                                        `${call.recipientUsername} rejected your call.`
                                    );

                                    setActiveCall(null);
                                    setIncomingCall(null);

                                    cleanup();

                                    break;

                                case "CALL_CANCELLED":

                                    setCallMessage(
                                        "The caller cancelled the call."
                                    );

                                    setIncomingCall(null);
                                    setActiveCall(null);

                                    cleanup();

                                    break;

                                case "CALL_ENDED":

                                    setCallMessage(
                                        "The call has ended."
                                    );

                                    setIncomingCall(null);
                                    setActiveCall(null);

                                    cleanup();

                                    break;

                                case "CALL_MISSED":

                                    setCallMessage(
                                        `You missed a call from ${call.callerUsername}.`
                                    );

                                    setIncomingCall(null);
                                    setActiveCall(null);

                                    cleanup();

                                    break;

                                case "CALL_NO_ANSWER":

                                    setCallMessage(
                                        "The recipient did not answer your call."
                                    );

                                    setActiveCall(null);

                                    cleanup();

                                    break;

                                default:

                                    console.log(
                                        "Unhandled call event:",
                                        notification.event
                                    );
                            }

                        } catch (err) {

                            console.error(
                                "Failed to parse call notification:",
                                err
                            );
                        }
                    }
                );
            },

            onStompError: (frame) => {

                console.error(
                    "Personal WebSocket STOMP error:",
                    frame.headers["message"],
                    frame.body
                );
            },

            onWebSocketError: (event) => {

                console.error(
                    "Personal WebSocket error:",
                    event
                );
            },

            onWebSocketClose: () => {

                console.log(
                    "Personal WebSocket disconnected"
                );
            },

        });

        client.activate();

        return () => {

            cancelled = true;

            void client.deactivate();
        };

    }, [
        token,
        isAuthenticated,
        currentUsername,
        handleConversationUpdate,
        startOutgoingAudio,
        cleanup,
    ]);

    // -----------------------------------------
    // Authentication loading state
    // -----------------------------------------

    if (
        authLoading ||
        !isAuthenticated ||
        !token
    ) {

        return (
            <div className="flex h-screen items-center justify-center">
                Loading LiveConnect...
            </div>
        );
    }

    // -----------------------------------------
    // Main UI
    // -----------------------------------------

    return (

        <main className="relative flex h-screen overflow-hidden bg-white">

            {/* Sidebar */}

            <div className="w-full shrink-0 md:w-[360px]">

                <ChatSidebar
                    conversations={conversations}

                    selectedConversationId={
                        selectedConversation?.conversationId ?? null
                    }

                    onSelectConversation={
                        setSelectedConversation
                    }

                    loading={loading}

                    error={error}
                />

            </div>

            {/* Chat window */}

            <div className="hidden min-w-0 flex-1 md:block">

                <ChatWindow
                    conversation={selectedConversation}

                    token={token}

                    onStartAudioCall={
                        handleStartAudioCall
                    }

                    isCallLoading={callLoading}
                />

            </div>

            {/* Remote audio element */}

            <audio
                ref={remoteAudioRef}
                autoPlay
                playsInline
            />

            {/* Incoming call / status notification */}

            {(incomingCall || callMessage) && (

                <div className="absolute right-5 top-20 z-30 w-80 rounded-xl border border-gray-200 bg-white p-4 shadow-xl">

                    {incomingCall ? (

                        <>

                            <div className="flex items-center gap-3">

                                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-green-100 text-xl">
                                    📞
                                </div>

                                <div>

                                    <p className="font-semibold text-gray-900">
                                        Incoming {incomingCall.call.callType.toLowerCase()} call
                                    </p>

                                    <p className="text-sm text-gray-600">
                                        {incomingCall.call.callerUsername} is calling you.
                                    </p>

                                </div>

                            </div>

                            <div className="mt-4 flex gap-3">

                                <button
                                    onClick={handleAcceptCall}
                                    disabled={callLoading || !!activeCall}
                                    className="flex-1 rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                    {callLoading ? "Please wait..." : "Accept"}
                                </button>

                                <button
                                    onClick={handleRejectCall}
                                    disabled={callLoading}
                                    className="flex-1 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                    {callLoading ? "Please wait..." : "Reject"}
                                </button>

                            </div>

                        </>

                    ) : (

                        <div className="flex items-start justify-between gap-3">

                            <p className="text-sm text-gray-700">
                                {callMessage}
                            </p>

                            <button
                                onClick={() => setCallMessage(null)}
                                className="text-gray-400 transition hover:text-gray-700"
                                aria-label="Dismiss notification"
                            >
                                ✕
                            </button>

                        </div>

                    )}

                </div>

            )}

            {/* Active call panel */}

            {activeCall && (

                <div className="absolute bottom-6 right-5 z-30 w-80 rounded-xl border border-gray-200 bg-white p-5 shadow-xl">

                    <div className="flex items-center gap-3">

                        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-green-100 text-2xl">
                            📞
                        </div>

                        <div>

                            <p className="font-semibold text-gray-900">
                                Audio call
                            </p>

                            <p className="text-sm text-gray-600">
                                {activeCall.callerUsername === currentUsername
                                    ? activeCall.recipientUsername
                                    : activeCall.callerUsername}
                            </p>

                            <p className="text-xs text-gray-500">
                                {callState}
                            </p>

                        </div>

                    </div>

                    {webRTCError && (

                        <p className="mt-3 text-sm text-red-600">
                            {webRTCError}
                        </p>

                    )}

                    <div className="mt-5 flex gap-3">

                        <button
                            type="button"
                            onClick={toggleMute}
                            disabled={activeCall.status !== "ACCEPTED"}
                            className="flex-1 rounded-lg bg-gray-100 px-4 py-2 text-sm font-semibold text-gray-800 hover:bg-gray-200 disabled:opacity-50"
                        >
                            {isMuted ? "Unmute" : "Mute"}
                        </button>

                        <button
                            type="button"
                            onClick={handleEndCall}
                            disabled={callLoading}
                            className="flex-1 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                        >
                            End call
                        </button>

                    </div>

                </div>

            )}

            {/* Logout */}

            <button
                onClick={() => {
                    cleanup();
                    logout();
                    router.replace("/login");
                }}
                className="absolute right-5 top-5 z-10 rounded-lg bg-red-500 px-4 py-2 text-sm font-medium text-white transition hover:bg-red-600"
            >
                Logout
            </button>

        </main>
    );
}
