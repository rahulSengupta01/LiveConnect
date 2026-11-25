
package com.liveconnect.backend.service;

import com.liveconnect.backend.dto.call.CallResponse;
import com.liveconnect.backend.dto.call.InitiateCallRequest;

import java.util.UUID;

public interface CallService {

    CallResponse initiateCall(String callerUsername, InitiateCallRequest request);

    CallResponse acceptCall(String username, UUID callId);

    CallResponse rejectCall(String username, UUID callId);

    CallResponse cancelCall(String username, UUID callId);

    CallResponse endCall(String username, UUID callId);

    void expireUnansweredCalls();

    // Notify a user about missed calls that haven't been delivered yet.
    void notifyPendingMissedCalls(String username);
}
