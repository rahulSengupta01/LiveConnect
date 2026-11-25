package com.liveconnect.backend.service.impl;

import com.liveconnect.backend.dto.call.CallSignalNotification;
import com.liveconnect.backend.dto.call.CallSignalRequest;
import com.liveconnect.backend.entity.Call;
import com.liveconnect.backend.entity.enums.CallSignalType;
import com.liveconnect.backend.entity.enums.CallStatus;
import com.liveconnect.backend.repository.CallRepository;
import com.liveconnect.backend.service.CallSignalingService;

import lombok.RequiredArgsConstructor;

import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

@Service
@RequiredArgsConstructor
public class CallSignalingServiceImpl implements CallSignalingService {

    private final CallRepository callRepository;

    private final SimpMessagingTemplate messagingTemplate;

    @Override
    @Transactional(readOnly = true)
    public void sendSignal(String username, CallSignalRequest request) {

        UUID callId = request.getCallId();

        Call call = callRepository.findById(callId)
                .orElseThrow(() ->
                        new IllegalArgumentException("Call not found"));

        if (call.getStatus() != CallStatus.ACCEPTED) {
            throw new IllegalStateException(
                    "Signaling is allowed only for accepted calls");
        }

        String caller = call.getCaller().getUsername();
        String recipient = call.getRecipient().getUsername();

        boolean isCaller = caller.equals(username);
        boolean isRecipient = recipient.equals(username);

        if (!isCaller && !isRecipient) {
            throw new SecurityException(
                    "You are not a participant in this call");
        }

        validateSignal(request.getSignalType(), isCaller, request);

        String targetUsername = isCaller ? recipient : caller;

        CallSignalNotification notification =
                CallSignalNotification.builder()
                        .callId(callId)
                        .fromUsername(username)
                        .signalType(request.getSignalType())
                        .sdp(request.getSdp())
                        .candidate(request.getCandidate())
                        .sdpMid(request.getSdpMid())
                        .sdpMLineIndex(request.getSdpMLineIndex())
                        .build();

        messagingTemplate.convertAndSendToUser(
                targetUsername,
                "/queue/call-signals",
                notification
        );
    }

    private void validateSignal(
            CallSignalType signalType,
            boolean isCaller,
            CallSignalRequest request) {

        if (signalType == null) {
            throw new IllegalArgumentException("Signal type is required");
        }

        switch (signalType) {

            case OFFER:
                if (!isCaller || request.getSdp() == null
                        || request.getSdp().isBlank()) {
                    throw new IllegalArgumentException(
                            "Only the caller can send a valid SDP offer");
                }
                break;

            case ANSWER:
                if (isCaller || request.getSdp() == null
                        || request.getSdp().isBlank()) {
                    throw new IllegalArgumentException(
                            "Only the recipient can send a valid SDP answer");
                }
                break;

            case ICE_CANDIDATE:
                if (request.getCandidate() == null
                        || request.getCandidate().isBlank()) {
                    throw new IllegalArgumentException(
                            "ICE candidate is required");
                }
                break;
        }
    }
}