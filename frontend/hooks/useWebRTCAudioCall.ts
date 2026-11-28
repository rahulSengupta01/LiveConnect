
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Client } from "@stomp/stompjs";

import {
    CallSignalNotification,
    CallSignalRequest,
} from "@/types/call";

const WS_URL =
    process.env.NEXT_PUBLIC_WS_URL || "ws://localhost:8080/ws";

const RTC_CONFIGURATION: RTCConfiguration = {
    iceServers: [
        {
            urls: "stun:stun.l.google.com:19302",
        },
    ],
};

type CallRole = "CALLER" | "RECIPIENT";

type AudioCallState =
    | "IDLE"
    | "CONNECTING"
    | "RINGING"
    | "CONNECTED"
    | "RECONNECTING"
    | "FAILED"
    | "ENDED";

export function useWebRTCAudioCall(token: string | null) {
    const [callState, setCallState] =
        useState<AudioCallState>("IDLE");

    const [localStream, setLocalStream] =
        useState<MediaStream | null>(null);

    const [remoteStream, setRemoteStream] =
        useState<MediaStream | null>(null);

    const [isMuted, setIsMuted] = useState(false);

    const [error, setError] =
        useState<string | null>(null);

    const clientRef = useRef<Client | null>(null);

    const peerConnectionRef =
        useRef<RTCPeerConnection | null>(null);

    const localStreamRef =
        useRef<MediaStream | null>(null);

    const remoteStreamRef =
        useRef<MediaStream | null>(null);

    const activeCallIdRef = useRef<string | null>(null);

    const roleRef = useRef<CallRole | null>(null);

    const pendingCandidatesRef =
        useRef<RTCIceCandidateInit[]>([]);

    const remoteDescriptionSetRef = useRef(false);

    const signalQueueRef = useRef<CallSignalRequest[]>([]);

    // -----------------------------------------
    // Send signaling data through STOMP
    // -----------------------------------------

    const sendSignal = useCallback(
        (signal: CallSignalRequest) => {
            const client = clientRef.current;

            if (!client?.connected) {
                signalQueueRef.current.push(signal);
                return;
            }

            client.publish({
                destination: "/app/call.signal",
                body: JSON.stringify(signal),
            });

            console.log("[WEBRTC SIGNAL SENT]", signal.signalType);
        },
        []
    );

    // -----------------------------------------
    // Process queued signaling messages
    // -----------------------------------------

    const flushSignalQueue = useCallback(() => {
        const client = clientRef.current;

        if (!client?.connected) return;

        while (signalQueueRef.current.length > 0) {
            const signal = signalQueueRef.current.shift();

            if (!signal) continue;

            client.publish({
                destination: "/app/call.signal",
                body: JSON.stringify(signal),
            });
        }
    }, []);

    // -----------------------------------------
    // Get microphone stream
    // -----------------------------------------

    const acquireMicrophone = useCallback(async () => {
        if (localStreamRef.current) {
            return localStreamRef.current;
        }

        if (!navigator.mediaDevices?.getUserMedia) {
            throw new Error(
                "Microphone access is unavailable. Use localhost or HTTPS."
            );
        }

        const stream = await navigator.mediaDevices.getUserMedia({
            audio: {
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true,
            },
            video: false,
        });

        localStreamRef.current = stream;
        setLocalStream(stream);

        return stream;
    }, []);

    // -----------------------------------------
    // Create peer connection
    // -----------------------------------------

    const createPeerConnection = useCallback(
        async (callId: string) => {
            if (peerConnectionRef.current) {
                return peerConnectionRef.current;
            }

            const stream = await acquireMicrophone();

            const peerConnection =
                new RTCPeerConnection(RTC_CONFIGURATION);

            peerConnectionRef.current = peerConnection;

            stream.getAudioTracks().forEach((track) => {
                peerConnection.addTrack(track, stream);
            });

            peerConnection.onicecandidate = (event) => {
                if (!event.candidate) return;

                sendSignal({
                    callId,
                    signalType: "ICE_CANDIDATE",
                    candidate: event.candidate.candidate,
                    sdpMid: event.candidate.sdpMid,
                    sdpMLineIndex: event.candidate.sdpMLineIndex,
                });
            };

            peerConnection.ontrack = (event) => {
                const stream = event.streams[0];

                if (!stream) return;

                remoteStreamRef.current = stream;
                setRemoteStream(stream);

                console.log("[WEBRTC] Remote audio track received");
            };

            peerConnection.onconnectionstatechange = () => {
                console.log(
                    "[WEBRTC CONNECTION STATE]",
                    peerConnection.connectionState
                );

                switch (peerConnection.connectionState) {
                    case "connected":
                        setCallState("CONNECTED");
                        setError(null);
                        break;

                    case "connecting":
                        setCallState("CONNECTING");
                        break;

                    case "disconnected":
                        setCallState("RECONNECTING");
                        break;

                    case "failed":
                        setCallState("FAILED");
                        setError(
                            "Unable to establish the audio connection."
                        );
                        break;

                    case "closed":
                        setCallState("ENDED");
                        break;
                }
            };

            peerConnection.oniceconnectionstatechange = () => {
                console.log(
                    "[WEBRTC ICE STATE]",
                    peerConnection.iceConnectionState
                );
            };

            return peerConnection;
        },
        [acquireMicrophone, sendSignal]
    );

    // -----------------------------------------
    // Process received ICE candidates
    // -----------------------------------------

    const addIceCandidate = useCallback(
        async (candidate: RTCIceCandidateInit) => {
            const peerConnection = peerConnectionRef.current;

            if (!peerConnection || !remoteDescriptionSetRef.current) {
                pendingCandidatesRef.current.push(candidate);
                return;
            }

            try {
                await peerConnection.addIceCandidate(
                    new RTCIceCandidate(candidate)
                );
            } catch (err) {
                console.error(
                    "[WEBRTC] Failed to add ICE candidate:",
                    err
                );
            }
        },
        []
    );

    const flushPendingCandidates = useCallback(async () => {
        const peerConnection = peerConnectionRef.current;

        if (!peerConnection || !remoteDescriptionSetRef.current) {
            return;
        }

        const candidates = pendingCandidatesRef.current.splice(0);

        for (const candidate of candidates) {
            await peerConnection.addIceCandidate(
                new RTCIceCandidate(candidate)
            );
        }
    }, []);

    // -----------------------------------------
    // Handle incoming WebRTC signaling
    // -----------------------------------------

    const handleSignal = useCallback(
        async (signal: CallSignalNotification) => {
            if (signal.callId !== activeCallIdRef.current) {
                return;
            }

            console.log(
                "[WEBRTC SIGNAL RECEIVED]",
                signal.signalType,
                signal.fromUsername
            );

            try {
                if (signal.signalType === "OFFER") {
                    if (roleRef.current !== "RECIPIENT" || !signal.sdp) {
                        return;
                    }

                    const peerConnection =
                        await createPeerConnection(signal.callId);

                    await peerConnection.setRemoteDescription(
                        new RTCSessionDescription({
                            type: "offer",
                            sdp: signal.sdp,
                        })
                    );

                    remoteDescriptionSetRef.current = true;

                    await flushPendingCandidates();

                    const answer =
                        await peerConnection.createAnswer();

                    await peerConnection.setLocalDescription(answer);

                    sendSignal({
                        callId: signal.callId,
                        signalType: "ANSWER",
                        sdp: answer.sdp,
                    });

                    setCallState("CONNECTING");
                }

                if (signal.signalType === "ANSWER") {
                    if (roleRef.current !== "CALLER" || !signal.sdp) {
                        return;
                    }

                    const peerConnection =
                        peerConnectionRef.current;

                    if (!peerConnection) return;

                    await peerConnection.setRemoteDescription(
                        new RTCSessionDescription({
                            type: "answer",
                            sdp: signal.sdp,
                        })
                    );

                    remoteDescriptionSetRef.current = true;

                    await flushPendingCandidates();

                    setCallState("CONNECTING");
                }

                if (
                    signal.signalType === "ICE_CANDIDATE" &&
                    signal.candidate
                ) {
                    await addIceCandidate({
                        candidate: signal.candidate,
                        sdpMid: signal.sdpMid ?? null,
                        sdpMLineIndex: signal.sdpMLineIndex ?? null,
                    });
                }
            } catch (err) {
                console.error("[WEBRTC] Signaling error:", err);

                setError(
                    err instanceof Error
                        ? err.message
                        : "WebRTC signaling failed."
                );

                setCallState("FAILED");
            }
        },
        [
            createPeerConnection,
            sendSignal,
            addIceCandidate,
            flushPendingCandidates,
        ]
    );

    // -----------------------------------------
    // Dedicated STOMP signaling connection
    // -----------------------------------------

    useEffect(() => {
        if (!token) return;

        const client = new Client({
            brokerURL: WS_URL,

            connectHeaders: {
                Authorization: `Bearer ${token}`,
            },

            reconnectDelay: 5000,
            heartbeatIncoming: 10000,
            heartbeatOutgoing: 10000,

            onConnect: () => {
                console.log("[WEBRTC] Signaling connected");

                client.subscribe(
                    "/user/queue/call-signals",
                    (frame) => {
                        try {
                            const signal: CallSignalNotification =
                                JSON.parse(frame.body);

                            void handleSignal(signal);
                        } catch (err) {
                            console.error(
                                "[WEBRTC] Invalid signaling message:",
                                err
                            );
                        }
                    }
                );

                flushSignalQueue();
            },

            onStompError: (frame) => {
                console.error(
                    "[WEBRTC] STOMP error:",
                    frame.headers["message"],
                    frame.body
                );
            },

            onWebSocketError: (event) => {
                console.error("[WEBRTC] WebSocket error:", event);
            },
        });

        clientRef.current = client;
        client.activate();

        return () => {
            clientRef.current = null;
            void client.deactivate();
        };
    }, [token, handleSignal, flushSignalQueue]);

    // -----------------------------------------
    // Caller: create and send SDP offer
    // -----------------------------------------

    const startOutgoingAudio = useCallback(
        async (callId: string) => {
            try {
                setError(null);
                activeCallIdRef.current = callId;
                roleRef.current = "CALLER";

                remoteDescriptionSetRef.current = false;
                pendingCandidatesRef.current = [];

                setCallState("CONNECTING");

                const peerConnection =
                    await createPeerConnection(callId);

                const offer =
                    await peerConnection.createOffer();

                await peerConnection.setLocalDescription(offer);

                sendSignal({
                    callId,
                    signalType: "OFFER",
                    sdp: offer.sdp,
                });

                setCallState("RINGING");
            } catch (err) {
                console.error(
                    "[WEBRTC] Unable to start outgoing audio:",
                    err
                );

                setError(
                    err instanceof Error
                        ? err.message
                        : "Unable to start audio call."
                );

                setCallState("FAILED");
            }
        },
        [createPeerConnection, sendSignal]
    );

    // -----------------------------------------
    // Recipient: prepare to receive SDP offer
    // -----------------------------------------

    const prepareIncomingAudio = useCallback(
        async (callId: string) => {
            try {
                setError(null);
                activeCallIdRef.current = callId;
                roleRef.current = "RECIPIENT";

                remoteDescriptionSetRef.current = false;
                pendingCandidatesRef.current = [];

                setCallState("CONNECTING");

                await createPeerConnection(callId);

                setCallState("RINGING");
            } catch (err) {
                console.error(
                    "[WEBRTC] Unable to prepare incoming audio:",
                    err
                );

                setError(
                    err instanceof Error
                        ? err.message
                        : "Unable to access microphone."
                );

                setCallState("FAILED");
            }
        },
        [createPeerConnection]
    );

    // -----------------------------------------
    // Mute / unmute microphone
    // -----------------------------------------

    const toggleMute = useCallback(() => {
        const stream = localStreamRef.current;

        if (!stream) return;

        const nextMuted = !isMuted;

        stream.getAudioTracks().forEach((track) => {
            track.enabled = !nextMuted;
        });

        setIsMuted(nextMuted);
    }, [isMuted]);

    // -----------------------------------------
    // End and clean up local WebRTC resources
    // -----------------------------------------

    const cleanup = useCallback(() => {
        peerConnectionRef.current?.close();
        peerConnectionRef.current = null;

        localStreamRef.current?.getTracks().forEach((track) => {
            track.stop();
        });

        remoteStreamRef.current?.getTracks().forEach((track) => {
            track.stop();
        });

        localStreamRef.current = null;
        remoteStreamRef.current = null;

        activeCallIdRef.current = null;
        roleRef.current = null;

        pendingCandidatesRef.current = [];
        signalQueueRef.current = [];
        remoteDescriptionSetRef.current = false;

        setLocalStream(null);
        setRemoteStream(null);
        setIsMuted(false);
        setCallState("ENDED");
    }, []);

    return {
        callState,
        localStream,
        remoteStream,
        isMuted,
        error,
        startOutgoingAudio,
        prepareIncomingAudio,
        toggleMute,
        cleanup,
    };
}
