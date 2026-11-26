import {
    CallResponse,
    InitiateCallRequest,
} from "@/types/call";

const API_URL =
    process.env.NEXT_PUBLIC_API_BASE_URL ||
    "http://localhost:8080";

async function callApi<T>(
    token: string,
    endpoint: string,
    method: "GET" | "POST" = "POST",
    body?: unknown
): Promise<T> {
    const response = await fetch(`${API_URL}${endpoint}`, {
        method,
        headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
        },
        ...(body !== undefined
            ? { body: JSON.stringify(body) }
            : {}),
    });

    if (!response.ok) {
        const message = await response.text();

        throw new Error(
            message || `Call API failed: ${response.status}`
        );
    }

    return response.json() as Promise<T>;
}

export function initiateCall(
    token: string,
    request: InitiateCallRequest
): Promise<CallResponse> {
    return callApi<CallResponse>(
        token,
        "/api/calls",
        "POST",
        request
    );
}

export function acceptCall(
    token: string,
    callId: string
): Promise<CallResponse> {
    return callApi<CallResponse>(
        token,
        `/api/calls/${callId}/accept`
    );
}

export function rejectCall(
    token: string,
    callId: string
): Promise<CallResponse> {
    return callApi<CallResponse>(
        token,
        `/api/calls/${callId}/reject`
    );
}

export function cancelCall(
    token: string,
    callId: string
): Promise<CallResponse> {
    return callApi<CallResponse>(
        token,
        `/api/calls/${callId}/cancel`
    );
}

export function endCall(
    token: string,
    callId: string
): Promise<CallResponse> {
    return callApi<CallResponse>(
        token,
        `/api/calls/${callId}/end`
    );
}