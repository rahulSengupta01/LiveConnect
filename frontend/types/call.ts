export type CallType = "AUDIO" | "VIDEO";

export type CallStatus =
    | "RINGING"
    | "ACCEPTED"
    | "REJECTED"
    | "MISSED"
    | "ENDED"
    | "CANCELLED";

export type CallEvent =
    | "INCOMING_CALL"
    | "CALL_ACCEPTED"
    | "CALL_REJECTED"
    | "CALL_CANCELLED"
    | "CALL_ENDED"
    | "CALL_MISSED"
    | "CALL_NO_ANSWER";

export type CallSignalType =
    | "OFFER"
    | "ANSWER"
    | "ICE_CANDIDATE";

export interface CallResponse {
    callId: string;
    callerUsername: string;
    recipientUsername: string;
    callType: CallType;
    status: CallStatus;
    createdAt: string;
    answeredAt: string | null;
    endedAt: string | null;
}


export interface CallNotification {
    event: CallEvent;
    call: CallResponse;
}


export interface CallSignalNotification {
    callId: string;
    fromUsername: string;
    signalType: CallSignalType;
    sdp?: string | null;
    candidate?: string | null;
    sdpMid?: string | null;
    sdpMLineIndex?: number | null;
}

export interface InitiateCallRequest {
    recipientUsername: string;
    callType: CallType;
}

export interface CallSignalRequest {
    callId: string;
    signalType: CallSignalType;
    sdp?: string;
    candidate?: string;
    sdpMid?: string | null;
    sdpMLineIndex?: number | null;
}