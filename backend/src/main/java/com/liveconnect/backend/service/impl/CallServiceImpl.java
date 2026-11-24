
package com.liveconnect.backend.service.impl;

import com.liveconnect.backend.dto.call.CallResponse;
import com.liveconnect.backend.dto.call.InitiateCallRequest;
import com.liveconnect.backend.entity.Call;
import com.liveconnect.backend.entity.User;
import com.liveconnect.backend.entity.enums.CallStatus;
import com.liveconnect.backend.repository.CallRepository;
import com.liveconnect.backend.repository.UserRepository;
import com.liveconnect.backend.service.CallService;
import com.liveconnect.backend.presence.WebSocketPresenceService;

import lombok.RequiredArgsConstructor;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Transactional
public class CallServiceImpl implements CallService {

    private final CallRepository callRepository;
    private final UserRepository userRepository;
    private final WebSocketPresenceService presenceService;

    @Override
    public CallResponse initiateCall(String callerUsername, InitiateCallRequest request) {

        User caller = userRepository.findByUsername(callerUsername)
                .orElseThrow(() -> new RuntimeException("Caller not found"));

        User recipient = userRepository.findByUsername(request.getRecipientUsername())
                .orElseThrow(() -> new RuntimeException("Recipient not found"));

        if (caller.getUsername().equals(recipient.getUsername())) {
            throw new RuntimeException("You cannot call yourself");
        }

        boolean recipientOnline = presenceService.isOnline(recipient.getUsername());

        CallStatus status = recipientOnline
                ? CallStatus.RINGING
                : CallStatus.MISSED;

        Call call = Call.builder()
                .caller(caller)
                .recipient(recipient)
                .callType(request.getCallType())
                .status(status)
                .build();

        Call savedCall = callRepository.save(call);

        return mapToResponse(savedCall);
    }

    @Override
    public CallResponse acceptCall(String username, UUID callId) {

        Call call = callRepository.findByIdAndRecipient_Username(callId, username)
                .orElseThrow(() -> new RuntimeException("Call not found"));

        if (call.getStatus() != CallStatus.RINGING) {
            throw new RuntimeException("This call is no longer ringing");
        }

        call.setStatus(CallStatus.ACCEPTED);
        call.setAnsweredAt(LocalDateTime.now());

        return mapToResponse(callRepository.save(call));
    }

    @Override
    public CallResponse rejectCall(String username, UUID callId) {

        Call call = callRepository.findByIdAndRecipient_Username(callId, username)
                .orElseThrow(() -> new RuntimeException("Call not found"));

        if (call.getStatus() != CallStatus.RINGING) {
            throw new RuntimeException("This call is no longer ringing");
        }

        call.setStatus(CallStatus.REJECTED);
        call.setEndedAt(LocalDateTime.now());

        return mapToResponse(callRepository.save(call));
    }

    @Override
    public CallResponse cancelCall(String username, UUID callId) {

        Call call = callRepository.findByIdAndCaller_Username(callId, username)
                .orElseThrow(() -> new RuntimeException("Call not found"));

        if (call.getStatus() != CallStatus.RINGING) {
            throw new RuntimeException("Only ringing calls can be cancelled");
        }

        call.setStatus(CallStatus.CANCELLED);
        call.setEndedAt(LocalDateTime.now());

        return mapToResponse(callRepository.save(call));
    }

    @Override
    public CallResponse endCall(String username, UUID callId) {

        Call call = callRepository.findById(callId)
                .orElseThrow(() -> new RuntimeException("Call not found"));

        boolean isParticipant =
                call.getCaller().getUsername().equals(username)
                || call.getRecipient().getUsername().equals(username);

        if (!isParticipant) {
            throw new RuntimeException("You are not a participant in this call");
        }

        if (call.getStatus() != CallStatus.ACCEPTED) {
            throw new RuntimeException("Only accepted calls can be ended");
        }

        call.setStatus(CallStatus.ENDED);
        call.setEndedAt(LocalDateTime.now());

        return mapToResponse(callRepository.save(call));
    }

    private CallResponse mapToResponse(Call call) {

        return CallResponse.builder()
                .callId(call.getId())
                .callerUsername(call.getCaller().getUsername())
                .recipientUsername(call.getRecipient().getUsername())
                .callType(call.getCallType())
                .status(call.getStatus())
                .createdAt(call.getCreatedAt())
                .answeredAt(call.getAnsweredAt())
                .endedAt(call.getEndedAt())
                .build();
    }
}
